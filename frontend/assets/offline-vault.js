/* Uma única cópia criptografada por perfil do navegador. Nada em localStorage. */
(() => {
    const DAY = 86400000;
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const DB = 'connectylon-offline-v1';
    const AAD = encoder.encode(DB);
    const RELOAD_TOKEN = 'connectylon.reload.v62';
    const HANDOFF_MS = 15000;
    let dbPromise, key, data, record, epoch = 0, tail = Promise.resolve();
    const serial = fn => { const run = tail.then(fn, fn); tail = run.catch(() => {}); return run; };
    function supported() { return !!(globalThis.isSecureContext && globalThis.crypto?.subtle && globalThis.indexedDB); }
    function db() {
        if (!supported()) throw Error('Modo offline requer HTTPS ou localhost e IndexedDB.');
        return dbPromise ||= new Promise((resolve, reject) => {
            const req = indexedDB.open(DB, 1);
            req.onupgradeneeded = () => req.result.createObjectStore('vault');
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(Error('Armazenamento local indisponível.'));
        });
    }
    async function read() {
        const d = await db();
        return new Promise((resolve, reject) => {
            const tx = d.transaction('vault', 'readonly');
            const req = tx.objectStore('vault').get('current');
            tx.oncomplete = () => resolve(req.result);
            tx.onabort = tx.onerror = () => reject(Error('Não foi possível ler a cópia local.'));
        });
    }
    // Compare-and-swap: outra aba não pode sobrescrever uma fila mais recente.
    async function write(next, expected) {
        const d = await db();
        return new Promise((resolve, reject) => {
            const tx = d.transaction('vault', 'readwrite');
            const store = tx.objectStore('vault'), req = store.get('current');
            let conflict = false;
            req.onsuccess = () => {
                if ((req.result?.version ?? null) !== expected) { conflict = true; tx.abort(); return; }
                if (next) store.put(next, 'current'); else store.delete('current');
            };
            tx.oncomplete = resolve;
            tx.onabort = tx.onerror = () => reject(Error(conflict ? 'Cópia alterada em outra aba. Bloqueie e desbloqueie novamente.' : 'Não foi possível gravar a cópia local.'));
        });
    }
    async function derive(pass, salt) {
        const material = await crypto.subtle.importKey('raw', encoder.encode(pass), 'PBKDF2', false, ['deriveKey']);
        return crypto.subtle.deriveKey({name:'PBKDF2', hash:'SHA-256', salt, iterations:600000}, material,
            {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
    }
    // Somente uma capacidade descartável vai para sessionStorage. A CryptoKey fica em RAM
    // no service worker e nunca é gravada em IndexedDB, cache ou armazenamento web.
    function worker() { return globalThis.navigator?.serviceWorker?.controller; }
    function takeReloadToken() {
        try {
            const token=window.sessionStorage.getItem(RELOAD_TOKEN);
            window.sessionStorage.removeItem(RELOAD_TOKEN);
            return token;
        } catch { return null; }
    }
    function discardReload() {
        const token=takeReloadToken();
        if(token) try { worker()?.postMessage({type:'CY_RELOAD_REVOKE',token}); } catch {}
    }
    function prepareReload(deadline,idleUntil=deadline) {
        discardReload();
        const now=Date.now(), target=worker();
        if(!target || !key || !record || !data || age(data,now)==='expired' ||
           !Number.isFinite(deadline) || deadline<=now || !Number.isFinite(idleUntil) || idleUntil<=now) return false;
        const token=crypto.randomUUID();
        try {
            window.sessionStorage.setItem(RELOAD_TOKEN,token);
            target.postMessage({type:'CY_RELOAD_OFFER',token,key,version:record.version,
                expiresAt:Math.min(deadline,idleUntil,now+HANDOFF_MS),idleUntil});
            return true;
        } catch { discardReload(); return false; }
    }
    function requestReloadKey(token) {
        return new Promise(resolve=>{
            const target=worker();
            if(!target || typeof MessageChannel!=='function') { resolve(null); return; }
            const channel=new MessageChannel();
            let done=false;
            const finish=value=>{
                if(done)return;done=true;clearTimeout(timer);channel.port1.close();resolve(value);
            };
            const timer=setTimeout(()=>finish(null),1200);
            channel.port1.onmessage=event=>finish(event.data||null);
            try { target.postMessage({type:'CY_RELOAD_TAKE',token},[channel.port2]); }
            catch { channel.port2.close();finish(null); }
        });
    }
    async function resumeReload() {
        const token=takeReloadToken();
        if(!token)return null;
        // Um novo acesso ou restauração de navegação não é um recarregamento autorizado.
        if(globalThis.performance?.getEntriesByType('navigation')?.[0]?.type!=='reload') {
            try { worker()?.postMessage({type:'CY_RELOAD_REVOKE',token}); } catch {}
            return null;
        }
        const e=epoch, grant=await requestReloadKey(token);
        if(!grant || !grant.key || !Number.isFinite(grant.expiresAt) || !Number.isFinite(grant.idleUntil) || Date.now()>=grant.expiresAt || Date.now()>=grant.idleUntil) return null;
        return serial(async()=>{
            if(e!==epoch || Date.now()>=grant.expiresAt || data) return null;
            const r=await read();
            if(e!==epoch || !r || r.signedOut || r.version!==grant.version) return null;
            let value;
            try { value=await unseal(r,grant.key); } catch { return null; }
            if(e!==epoch || Date.now()>=grant.expiresAt || value.schema!==1 ||
               !Array.isArray(value.clients) || !Array.isArray(value.events) || age(value)==='expired') return null;
            key=grant.key;record=r;data=value;
            return {...info(),idleUntil:grant.idleUntil};
        });
    }
    // PRF deriva uma chave local a partir da credencial WebAuthn, não de um PIN armazenado.
    function deviceCanAttempt() {
        return supported() && !!globalThis.PublicKeyCredential &&
            typeof globalThis.navigator?.credentials?.create==='function' &&
            typeof globalThis.navigator?.credentials?.get==='function';
    }
    async function deviceSupported() {
        try { return deviceCanAttempt() &&
            await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); }
        catch { return false; }
    }
    function random(n) { return crypto.getRandomValues(new Uint8Array(n)); }
    function equalBytes(a,b) {
        const x=new Uint8Array(a), y=new Uint8Array(b);
        return x.length===y.length && x.every((v,i)=>v===y[i]);
    }
    function deviceError(error) {
        if(error?.name==='NotAllowedError' || error?.name==='AbortError') return Error('O aparelho cancelou, expirou ou não autorizou o desbloqueio. Confira o bloqueio de tela e o provedor de chaves de acesso; tente novamente online.');
        if(error?.name==='NotSupportedError') return Error('Este autenticador não oferece o recurso WebAuthn/PRF necessário. Use a frase-senha offline.');
        if(error?.name==='SecurityError') return Error('O navegador não autorizou a credencial para este endereço. Abra o aplicativo pelo domínio HTTPS original.');
        return error;
    }
    async function deviceKey(method) {
        const assertion=await navigator.credentials.get({publicKey:{
            challenge:random(32), allowCredentials:[{type:'public-key',id:method.id,transports:['internal']}],
            userVerification:'required', timeout:60000, extensions:{prf:{eval:{first:method.input}}}
        }}).catch(error=>{throw deviceError(error);});
        const flags=new Uint8Array(assertion?.response?.authenticatorData||new ArrayBuffer(0))[32];
        const secret=assertion?.getClientExtensionResults()?.prf?.results?.first;
        if(!assertion || !equalBytes(assertion.rawId,method.id) || !(flags&4)
           || assertion.authenticatorAttachment==='cross-platform' || !secret || secret.byteLength!==32) {
            throw Error('Desbloqueio seguro com PRF indisponível neste dispositivo.');
        }
        const raw=new Uint8Array(secret);
        try {
            const material=await crypto.subtle.importKey('raw',raw,'HKDF',false,['deriveKey']);
            return await crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:method.input,info:encoder.encode('Connect Ylon vault WebAuthn v1')},
                material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
        } finally {raw.fill(0);}
    }
    async function enrollDevice() {
        if(!deviceCanAttempt()) throw Error('Biometria/PIN do aparelho indisponível neste navegador.');
        const input=random(32);
        const credential=await navigator.credentials.create({publicKey:{
            challenge:random(32),rp:{name:'Connect Ylon'},
            user:{id:random(32),name:'Connect Ylon — acesso local',displayName:'Connect Ylon Técnico'},
            pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
            authenticatorSelection:{authenticatorAttachment:'platform',residentKey:'required',requireResidentKey:true,userVerification:'required'},
            timeout:60000,attestation:'none',extensions:{prf:{eval:{first:input}}}
        }}).catch(error=>{throw deviceError(error);});
        if(!credential || (credential.authenticatorAttachment!=null && credential.authenticatorAttachment!=='platform') ||
            credential.getClientExtensionResults()?.prf?.enabled===false) {
            throw Error('O autenticador não oferece PRF para criptografia offline. Use a frase-senha como alternativa.');
        }
        const method={id:new Uint8Array(credential.rawId),input};
        // Exige uma leitura real da PRF antes de substituir o cofre legado.
        return {method,k:await deviceKey(method)};
    }
    async function seal(value, k, salt, method) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const ciphertext = await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:AAD}, k, encoder.encode(JSON.stringify(value)));
        return {salt, iv, ciphertext, version:crypto.randomUUID(), ...(method?{method}:{})};
    }
    async function unseal(r, k) {
        return JSON.parse(decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM', iv:r.iv, additionalData:AAD}, k, r.ciphertext)));
    }
    function lock(preserveReload=false) { if(!preserveReload)discardReload(); epoch++; key = data = record = null; }
    function requireOpen() { if (!data || !key) throw Error('Desbloqueie a cópia offline.'); }
    function age(value, now = Date.now()) {
        const elapsed = now - value.syncedAt;
        return value.blocked || elapsed < 0 || now < value.lastSeen - 60000 || elapsed >= 7*DAY ? 'expired' : elapsed >= 3*DAY ? 'warning' : 'valid';
    }
    function checkUsable() { requireOpen(); if (age(data) === 'expired') throw Error('Cópia offline vencida. Conecte e sincronize novamente.'); }
    function identity(value) { return {usuarioId:String(value.usuarioId), empresaId:String(value.empresaId), perfil:value.perfil}; }
    function same(a,b) { return a?.perfil === 'TECNICO' && b?.perfil === 'TECNICO' && a.usuarioId === b.usuarioId && a.empresaId === b.empresaId; }
    function assertIdentity(status, value) {
        if (!same(identity(status), value.owner)) throw Error('Esta cópia pertence a outra conta. Entre com a conta original.');
    }
    function assertEpoch(e) { if (e !== epoch) throw Error('Cópia bloqueada durante a operação.'); }
    async function persist(next, e) {
        assertEpoch(e);
        const k = key, r = record;
        const encrypted = await seal(next, k, r.salt,r.method);
        assertEpoch(e);
        await write(encrypted, r.version);
        assertEpoch(e);
        record = encrypted; data = next;
    }
    function info() {
        return data ? {device:data.device, owner:{...data.owner}, revision:data.revision, syncedAt:data.syncedAt,
            updatedAt:data.updatedAt, method:record?.method?'device':'phrase', pending:data.events.length, count:data.clients.length, state:age(data)} : null;
    }
    async function open(pass) {
        return serial(async () => {
            lock(); const e = epoch;
            const r = await read();
            if (!r) throw Error('Não existe uma cópia offline neste navegador.');
            if(r.method) throw Error('Use o desbloqueio do dispositivo.');
            const k = await derive(pass, r.salt);
            let value;
            try { value = await unseal(r,k); } catch { throw Error('Senha offline incorreta ou cópia corrompida.'); }
            assertEpoch(e);
            if (value.schema !== 1 || !Array.isArray(value.clients) || !Array.isArray(value.events)) throw Error('Cópia incompatível.');
            key = k; record = r; data = r.signedOut?{...value,blocked:true,session:null}:value;
            return info();
        });
    }
    function snapshotValue(snapshot, device, events, session=null) {
        if (snapshot.perfil !== 'TECNICO' || !Number.isSafeInteger(snapshot.usuarioId) || snapshot.usuarioId<=0
            || !Number.isSafeInteger(snapshot.empresaId) || snapshot.empresaId<=0 || !Number.isSafeInteger(snapshot.revisao)
            || !Array.isArray(snapshot.clientes) || !Array.isArray(snapshot.equipamentos)) throw Error('Resposta de sincronização inválida.');
        const groups = new Map();
        for (const item of snapshot.equipamentos) {
            const id = String(item.cliente_id);
            if (!groups.has(id)) groups.set(id, []);
            groups.get(id).push(item);
        }
        const now = Date.now();
        return {schema:1, owner:identity(snapshot), device, revision:snapshot.revisao,
            syncedAt:now, updatedAt:snapshot.atualizadoEm, lastSeen:now, events, ...(session?{session}:{}),
            clients:snapshot.clientes.filter(c=>c.ativo === true).map(c=>({...c, equipamentos:groups.get(String(c.id))||[]}))};
    }
    async function setup(pass, api) {
        return serial(async () => {
            if (pass.length < 12 || pass.length > 128) throw Error('Use uma frase-senha offline de 12 a 128 caracteres.');
            const e = epoch;
            if (await read()) throw Error('Já existe uma cópia. Desbloqueie ou apague antes de criar outra.');
            assertEpoch(e);
            const device = crypto.randomUUID();
            const snapshot = await api.get('/sync/snapshot?dispositivo='+encodeURIComponent(device));
            assertEpoch(e);
            const next = snapshotValue(snapshot,device,[]);
            const salt = crypto.getRandomValues(new Uint8Array(16)), k = await derive(pass,salt);
            const encrypted = await seal(next,k,salt);
            assertEpoch(e);
            await write(encrypted,null);
            assertEpoch(e);
            key=k; record=encrypted; data=next;
            await api.post('/sync/confirmar',{dispositivo:device,revisao:next.revision});
            assertEpoch(e);
            return info();
        });
    }
    async function method() {
        const r=await read(); return r ? (r.method?'device':'phrase') : null;
    }
    async function openDevice() {
        return serial(async()=>{
            lock(); const e=epoch, r=await read();
            if(!r?.method) throw Error('Configure o desbloqueio do dispositivo primeiro.');
            const k=await deviceKey(r.method);
            let value;
            try {value=await unseal(r,k);} catch {throw Error('Não foi possível abrir a cópia com esta credencial.');}
            assertEpoch(e);
            if(value.schema!==1 || !Array.isArray(value.clients) || !Array.isArray(value.events)) throw Error('Cópia incompatível.');
            key=k;record=r;data=r.signedOut?{...value,blocked:true,session:null}:value;
            return info();
        });
    }
    async function setupDevice(api,sessionProvider) {
        return serial(async()=>{
            const e=epoch;
            if(await read()) throw Error('Já existe uma cópia local.');
            assertEpoch(e);
            const {method,k}=await enrollDevice();
            assertEpoch(e);
            const device=crypto.randomUUID();
            const snapshot=await api.get('/sync/snapshot?dispositivo='+encodeURIComponent(device));
            assertEpoch(e);
            const next=snapshotValue(snapshot,device,[],validSession(sessionProvider?.()));
            const encrypted=await seal(next,k,random(16),method);
            assertEpoch(e); await write(encrypted,null); assertEpoch(e);
            key=k;record=encrypted;data=next;
            await api.post('/sync/confirmar',{dispositivo:device,revisao:next.revision});
            assertEpoch(e);return info();
        });
    }
    async function migrateDevice(api,sessionProvider) {
        return serial(async()=>{
            requireOpen();const e=epoch;
            if(record.method) throw Error('Desbloqueio do dispositivo já configurado.');
            // Inicie o diálogo nativo antes de esperar a rede (gesto do usuário).
            const {method,k}=await enrollDevice();
            assertEpoch(e);
            const status=await api.get('/sync/status?dispositivo='+encodeURIComponent(data.device));
            assertEpoch(e);assertIdentity(status,data);
            const next={...data,session:validSession(sessionProvider?.())};
            const encrypted=await seal(next,k,random(16),method);
            assertEpoch(e);await write(encrypted,record.version);assertEpoch(e);
            key=k;record=encrypted;data=next;
            return info();
        });
    }
    function validSession(session) {
        return session?.perfil==='TECNICO' && typeof session.accessToken==='string' &&
            typeof session.refreshToken==='string' && Number.isFinite(session.expiresAt)
            ? {accessToken:session.accessToken,refreshToken:session.refreshToken,perfil:'TECNICO',expiresAt:session.expiresAt}:null;
    }
    function restoredSession() {
        return data && record?.method && !data.blocked ? validSession(data.session):null;
    }
    async function rememberSession(session) {
        const e=epoch;
        return serial(async()=>{
            if(e!==epoch || !data || !record?.method || data.blocked) return;
            const next=validSession(session);
            if(!next || (data.session?.accessToken===next.accessToken && data.session?.refreshToken===next.refreshToken))return;
            await persist({...data,session:next},e);
        });
    }
    async function sync(api,sessionProvider) {
        return serial(async () => {
            requireOpen(); const e=epoch, device=data.device;
            let status;
            try {
                status = await api.get('/sync/status?dispositivo='+encodeURIComponent(device));
                assertEpoch(e); assertIdentity(status,data);
            } catch(error) {
                if (epoch===e && (error.status===401 || error.status===403)) await persist({...data,blocked:true,session:null},e);
                throw error;
            }
            if(record.method && validSession(sessionProvider?.())) {
                const next=validSession(sessionProvider());
                if(data.session?.refreshToken!==next.refreshToken) await persist({...data,session:next},e);
            }
            // A fila é persistida antes de exibir consultas e só removida após confirmação.
            while (data.events.length) {
                const batch=data.events.slice(0,100);
                const response=await api.post('/sync/consultas-offline',{dispositivo:device,eventos:batch});
                assertEpoch(e);
                if (response?.recebidos !== batch.length) throw Error('Confirmação de auditoria inválida.');
                await persist({...data,events:data.events.slice(batch.length)},e);
            }
            if(status.revisao===data.revision && !data.blocked) {
                const now=Date.now();
                await persist({...data,syncedAt:now,lastSeen:now,updatedAt:status.atualizadoEm, ...(record.method&&validSession(sessionProvider?.())?{session:validSession(sessionProvider())}:{})},e);
                return info();
            }
            const snapshot=await api.get('/sync/snapshot?dispositivo='+encodeURIComponent(device));
            assertEpoch(e); assertIdentity(snapshot,data);
            await persist(snapshotValue(snapshot,device,data.events,record.method?(validSession(sessionProvider?.())||data.session):null),e);
            await api.post('/sync/confirmar',{dispositivo:device,revisao:data.revision});
            assertEpoch(e);
            return info();
        });
    }
    const norm = s => String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    function search(q) {
        checkUsable(); const n=norm(q.trim());
        return data.clients.filter(c=>norm(c.nome).includes(n)||norm(c.codigo).includes(n))
            .sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR')).map(({id,codigo,nome,ativo,versao})=>({id,codigo,nome,ativo,versao}));
    }
    async function consult(id) {
        return serial(async () => {
            checkUsable(); const e=epoch;
            const client=data.clients.find(c=>String(c.id)===String(id));
            if (!client) throw Error('Cliente não disponível na cópia offline.');
            if (data.events.length >= 10000) throw Error('Limite de consultas pendentes. Sincronize para continuar.');
            const event={eventoId:crypto.randomUUID(),clienteId:client.id,ocorridoEm:new Date().toISOString()};
            await persist({...data,lastSeen:Math.max(Date.now(),data.lastSeen),events:[...data.events,event]},e);
            checkUsable();
            return structuredClone(client);
        });
    }
    async function block() {
        discardReload();
        return serial(async () => { if(data) await persist({...data,blocked:true,session:null},epoch); });
    }
    async function signOut() {
        discardReload();
        return serial(async()=>{
            if(data) {await persist({...data,blocked:true,session:null},epoch);return;}
            const r=await read();
            if(r) await write({...r,signedOut:true,version:crypto.randomUUID()},r.version);
        });
    }
    async function erase() {
        lock();
        return serial(async () => { const r=await read(); if(r) await write(null,r.version); });
    }
    window.connectYlonOffline=Object.freeze({supported,deviceSupported,deviceCanAttempt,prepareReload,resumeReload,discardReload,method,exists:async()=>!!(await read()),open,setup,openDevice,setupDevice,migrateDevice,restoredSession,rememberSession,sync,lock,info,search,consult,erase,block,signOut,assertIdentity});
})();
