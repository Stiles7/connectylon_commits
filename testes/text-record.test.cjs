const {test}=require('node:test');
const assert=require('node:assert/strict');
function element(tag){return {tag,children:[],setAttribute(){},append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children}}}
global.window={};global.document={createElement:element};
require('../frontend/assets/text-record.js');
test('numeração, espaços, tabulações, linhas vazias e texto literal',()=>{
 const container=element('main'), text='  A\r\n\tB\r\n\r\n<img src=x onerror=alert(1)>\r\n';
 window.connectYlonText.render(container,text);
 const [gutter,content]=container.children[0].children;
 assert.equal(gutter.textContent,'1\n2\n3\n4\n5');
 assert.equal(content.textContent,text);assert.equal(content.children.length,0);
});
test('seções em destaque mantêm exatamente o texto original',()=>{
 document.createTextNode=value=>({textContent:value});
 const container=element('main'),text='\r\nIP / PORTA INTERNO\r\n\tTeste <literal>\r\nMÓDULO ETHERNET\r\n';
 window.connectYlonText.render(container,text,true);
 const content=container.children[0].children[1];
 assert.equal(content.children.map(n=>n.textContent).join(''),text);
 assert.equal(content.children.filter(n=>n.className==='text-record-section').length,2);
});
