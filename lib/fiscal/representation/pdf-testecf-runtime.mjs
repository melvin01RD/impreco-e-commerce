/**
 * PDF TesteCF sin transmisión y cargado como ESM nativo.
 * No sustituir el import ESM de React-PDF por require(): @react-pdf/textkit
 * utiliza exportaciones condicionales de @react-pdf/hyphenate/en-us.
 */
import React from 'react';
import {Document,Page,Text,View,Image,StyleSheet,renderToBuffer} from '@react-pdf/renderer';
import QRCode from 'qrcode';
import {displayFiscalState} from './timbre-core.mjs';
import {prepareTestecfPdf} from './pdf-testecf-core.mjs';

const T=React.createElement;
const columns=[
 ['Detalle / descripción','30%'],['Cant.','8%'],['Precio','12%'],
 ['Desc.','10%'],['Base','13%'],['ITBIS','12%'],['Total','15%'],
];
const styles=StyleSheet.create({
 page:{fontFamily:'Helvetica',fontSize:9,color:'#1e293b',backgroundColor:'#fff',paddingTop:33,paddingBottom:49,paddingHorizontal:32},
 watermark:{fontSize:10,fontWeight:'bold',color:'#991b1b',borderColor:'#991b1b',borderWidth:1,paddingVertical:7,
  textAlign:'center',marginBottom:14},
 title:{fontSize:17,fontWeight:'bold',marginBottom:5},
 subtitle:{fontSize:9,color:'#475569',marginBottom:9},
 heading:{fontSize:11,fontWeight:'bold',marginTop:12,marginBottom:7},
 meta:{paddingBottom:8,marginBottom:9,borderBottomWidth:1,borderBottomColor:'#cbd5e1'},
 metaLine:{marginBottom:4},
 tableHeader:{flexDirection:'row',backgroundColor:'#e2e8f0',paddingVertical:7,paddingHorizontal:3,
   borderBottomWidth:1,borderBottomColor:'#94a3b8'},
 tableRow:{flexDirection:'row',paddingVertical:5,paddingHorizontal:3,borderBottomWidth:0.4,borderBottomColor:'#e2e8f0'},
 cell:{fontSize:7.6,lineHeight:1.3},
 label:{fontWeight:'bold',fontSize:7.3},
 section:{fontSize:11,fontWeight:'bold',marginBottom:7},
 summaryBox:{borderWidth:1,borderColor:'#cbd5e1',padding:10,marginTop:9},
 summaryRow:{flexDirection:'row',justifyContent:'space-between',marginBottom:5},
 summaryTotal:{fontSize:12,fontWeight:'bold'},
 qr:{width:100,height:100,marginTop:8},
 caption:{fontSize:8,color:'#475569',lineHeight:1.35,marginTop:4},
 security:{fontSize:9,marginTop:5},
 footer:{position:'absolute',bottom:17,left:32,right:32,flexDirection:'row',justifyContent:'space-between',
  color:'#991b1b',fontSize:7.4,borderTopWidth:0.5,borderTopColor:'#cbd5e1',paddingTop:5},
});
function cell(value,width,index,header=false){
 return T(Text,{key:index,style:{...styles.cell,...(header?styles.label:{}),width,
  textAlign:index===0?'left':'right',paddingRight:index===6?0:4}},String(value));
}
function tableHeader(){return T(View,{style:styles.tableHeader,wrap:false},
 ...columns.map(([label,width],i)=>cell(label,width,i,true)));
}
function tableRow(r){return T(View,{key:`line-${r.index}`,style:styles.tableRow,wrap:false},
 ...[`${r.index}. ${r.description}`,r.quantity,r.unitPrice,r.discount,r.base,r.tax,r.total]
  .map((value,i)=>cell(value,columns[i][1],i)));
}
function summaryRow(label,value,important=false){
 return T(View,{key:label,style:styles.summaryRow},
  T(Text,{style:important?styles.summaryTotal:{}},label),
  T(Text,{style:important?styles.summaryTotal:{}},`RD$ ${value}`));
}
function summaryBlock(view,qr){
 return T(View,{wrap:false},
  T(Text,{style:styles.heading},'Totales del documento de prueba'),
  T(View,{style:styles.summaryBox},
   summaryRow('Base gravada',view.summary.taxable),
   summaryRow('Base exenta',view.summary.exempt),
   summaryRow('Base gravada ITBIS 18 %',view.summary.rate18),
   summaryRow('Base gravada ITBIS 16 %',view.summary.rate16),
   summaryRow('Base imponible total',view.summary.base),
   summaryRow('ITBIS',view.summary.tax),
   summaryRow('TOTAL',view.summary.total,true)),
  T(Text,{style:styles.heading},'Verificación DGII (TesteCF)'),
  T(Image,{src:qr,style:styles.qr}),
  T(Text,{style:styles.security},`Código de seguridad: ${view.meta.securityCode}`),
  T(Text,{style:styles.caption},'Este QR solo es una URL de consulta. No acredita envío, aceptación ni validez fiscal.'),
  T(Text,{style:styles.caption},`Estado: ${displayFiscalState('unverified')}`));
}
function pdfPage(view,page,index,qr){
 const first=index===0;
 const header=first?[
  T(Text,{key:'title',style:styles.title},'Representación impresa de prueba e-CF'),
  T(View,{key:'issuer',style:styles.meta},
   T(Text,{style:styles.metaLine},`Emisor: ${view.issuerName}`),
   T(Text,{style:styles.metaLine},`RNC emisor: ${view.issuerTaxId}`),
   T(Text,{style:styles.metaLine},`e-NCF: ${view.meta.encf} · ${view.meta.encf.slice(0,3)}`),
   T(Text,{style:styles.metaLine},`Fecha de documento: ${view.issuedOn}`),
   T(Text,{style:styles.metaLine},`Firma digital: ${view.meta.signedAt}`)),
  T(View,{key:'buyer',style:styles.meta},
   T(Text,{style:styles.metaLine},`Comprador: ${view.buyerName}`),
   T(Text,{},`RNC comprador: ${view.buyerTaxId}`)),
 ]:[T(Text,{key:'continuation',style:styles.subtitle},`Continuación · ${view.meta.encf} · ${view.issuerTaxId}`)];
 return T(Page,{key:`page-${index}`,size:'A4',style:styles.page,wrap:true},
  T(Text,{style:styles.watermark,fixed:true},'TESTECF — NO EMITIDO / NO VÁLIDO EN PRODUCCIÓN'),
  ...header,
  ...(page.rows.length>0?[
   T(Text,{key:'section',style:styles.section},'Detalle de bienes y servicios'),
   tableHeader(),...page.rows.map(tableRow),
  ]:[]),
  ...(page.withSummary?[summaryBlock(view,qr)]:[]),
  T(View,{style:styles.footer,fixed:true},
   T(Text,{},'DOCUMENTO SINTÉTICO · NO ACREDITA ACEPTACIÓN DGII'),
   T(Text,{render:({pageNumber,totalPages})=>`Página ${pageNumber} de ${totalPages}`})));
}
export async function renderTestecfFiscalPdfEsm(snapshot,meta){
 const view=prepareTestecfPdf(snapshot,meta); // fail closed antes de generar el QR/PDF
 const qr=await QRCode.toDataURL(meta.qrUrl,{errorCorrectionLevel:'M',margin:2,width:300});
 const document=T(Document,{title:`TesteCF ${meta.encf} - NO EMITIDO`,author:'Impreco - Motor fiscal QA',
  subject:'Representación de prueba; sin validez fiscal'},
  ...view.pages.map((page,index)=>pdfPage(view,page,index,qr)));
 const buffer=await renderToBuffer(document);
 return Buffer.from(buffer);
}
