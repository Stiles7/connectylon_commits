import com.connectylon.demo.importer.MoniTextParserService;
import java.nio.charset.*;
import java.nio.file.*;
public class ParserTextual {
 static int count=0;
 static void check(boolean value){if(!value)throw new AssertionError("Falha teste "+(count+1));count++;}
 static void rejects(String s){try{MoniTextParserService.parse(s.getBytes(StandardCharsets.UTF_8));throw new AssertionError("Aceitou inválido");}catch(IllegalArgumentException e){count++;}}
 public static void main(String[] args)throws Exception{
   String body="M-0000 I-0000\r\n\r\n\tCampo  -  fictício\r\nSenha - teste\r\n";
   var one=MoniTextParserService.parse(("\uFEFF00450 Cliente Á\r\n"+body).getBytes(StandardCharsets.UTF_8));
   check(one.size()==1);check(one.get(0).codigo().equals("00450"));check(one.get(0).nome().equals("Cliente Á"));check(one.get(0).dadosTecnicos().equals(body));
   var cp=MoniTextParserService.parse(("000001 Nome ç\n"+body).getBytes(Charset.forName("windows-1252")));check(cp.get(0).dadosTecnicos().equals(body));
   StringBuilder batch=new StringBuilder();for(int i=1;i<=50;i++)batch.append("%05d Cliente teste %d\ntexto %d\n\n".formatted(i,i,i));
   var rows=MoniTextParserService.parse(batch.toString().getBytes(StandardCharsets.UTF_8));check(rows.size()==50);check(rows.get(49).dadosTecnicos().equals("texto 50\n\n"));
   rejects(batch+"00051 Excesso\ntexto\n");rejects("00450 A\ntexto\n00450 B\ntexto");rejects("sem cabeçalho\n");rejects("00450 A\n\n");rejects("00450    \ntexto");rejects("00450 A\n\0");
   check(MoniTextParserService.parse("00450 A\nX\n00451 B\nY".getBytes(StandardCharsets.UTF_8)).get(0).dadosTecnicos().equals("X\n"));
   if(args.length>0){var sample=MoniTextParserService.parse(Files.readAllBytes(Path.of(args[0])));System.out.println("Amostra: "+sample.size()+" registros aceitos (conteúdo omitido)");}
   System.out.println(count+" verificações de parser aprovadas");
 }
}
