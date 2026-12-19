// Static boss reticle. North is forward, outer arc radius = 1/3 texture width.
import fs from 'node:fs'
import {crc32,deflateSync} from 'node:zlib'

// Reserve high precision in the glow's alpha channel and the pale inner stroke.
function encodeRing(indices){
 const word=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
 const chunk=(tag,bytes)=>{
  const full=Buffer.concat([Buffer.from(tag),bytes])
  return Buffer.concat([word(bytes.length),full,word(crc32(full))])
 }
 const colors=[],alpha=[]
 for(let i=0;i<256;i++){
  const level=i<128?Math.round(i*255/127):255
  const light=i<128?0:(i-128)/127
  colors.push(255,Math.round(39+216*light),Math.round(52+198*light))
  alpha.push(level)
 }
 const header=Buffer.concat([word(576),word(576),Buffer.from([8,3,0,0,0])])
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('PLTE',Buffer.from(colors)),chunk('tRNS',Buffer.from(alpha)),chunk('IDAT',deflateSync(indices,{level:9})),chunk('IEND',Buffer.alloc(0))])
}
import { CdpBrowser } from './cdp-client.mjs'
function paint() {
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=576
 const g=canvas.getContext('2d')
 g.translate(288,288)
 g.scale(192/182,192/182)
 g.lineJoin='round'
 function glow(path,ink,width,blur,strength=1){
   g.save()
   g.shadowColor='rgba(255,35,48,'+strength+')'
   g.shadowBlur=blur
   if(width){g.strokeStyle=ink;g.lineWidth=width;g.stroke(path)}
   else {g.fillStyle=ink;g.fill(path)}
   g.restore()
 }
 const arc=r=>{
   const path=new Path2D()
   path.arc(0,0,r,Math.PI*.75,Math.PI*2.25)
   return path
 }
 const outer=arc(182),inner=arc(145)
 glow(outer,'#f3313b62',13,26)
 glow(outer,'#ff4d55aa',9,15)
 glow(outer,'#ffb0ab',6.4,6)
 glow(outer,'#fff5ed',3.5,3)
 glow(inner,'#fa434c75',6,13)
 glow(inner,'#ff8f8d',3,6)
 glow(inner,'#ffd5c9',1.25,2)
 const tip=new Path2D('M-31 -185 C-30 -211 -14 -248 0 -251 C14 -248 30 -211 31 -185 L14 -195 Q10 -225 0 -228 Q-10 -225 -14 -195 Z')
 glow(tip,'#ff686b',0,18)
 glow(tip,'#ffc0b8',0,7)
 const inset=new Path2D('M-12 -184 C-12 -207 -5 -225 0 -226 C5 -225 12 -207 12 -184 L4 -184 Q5 -206 0 -211 Q-5 -206 -4 -184 Z')
 glow(inset,'#ffdbd0',0,4)
 const shine=new Path2D()
 shine.ellipse(0,-182,11,3,0,0,Math.PI*2)
 glow(shine,'white',0,9)
 glow(shine,'white',0,5)
 for(const sign of [-1,1]){
  g.save()
  g.translate(sign*155,0)
  const chevron=new Path2D('M-21 8 L0 -22 L21 8 L14 10 L0 -8 L-14 10 Z M-5 13 L0 6 L5 13 L0 20 Z')
  glow(chevron,'#b0182a99',5,9)
  glow(chevron,'#ff9296',3,6)
  glow(chevron,'#fff1df',1.4,1)
  g.restore()
 }
 const pixels=g.getImageData(0,0,576,576).data
 const lines=[]
 for(let y=0;y<576;y++){
   const row=[0]
   for(let x=0;x<576;x++){
     const j=(y*576+x)*4,alpha=pixels[j+3],green=pixels[j+1]
     row.push(alpha<234||green<=39?Math.round(alpha*127/255):128+Math.round((green-39)*127/216))
   }
   lines.push(String.fromCharCode(...row))
 }
 return {indexed:btoa(lines.join('')),rgba:canvas.toDataURL().split(',')[1]}
}
const b=new CdpBrowser()
try{
 await b.launch({scaleFactor:1})
 const png=await b.evaluate('('+paint.toString()+')()')
 fs.mkdirSync(new URL('./assets/',import.meta.url),{recursive:true})
 fs.writeFileSync(new URL('./assets/target-ring.png',import.meta.url),encodeRing(Buffer.from(png.indexed,'base64')))
 fs.writeFileSync(new URL('./assets/target-ring-rgba.png',import.meta.url),Buffer.from(png.rgba,'base64'))
}finally{await b.close()}
