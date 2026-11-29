/* Small dependency-free encoder for actual native-window QA frames. */
'use strict';
const word=n=>Buffer.from([n&255,(n>>8)&255]);
module.exports=function encode(width,height,frames){
  const palette=Buffer.alloc(768);for(let i=0;i<256;i++){palette[i*3]=Math.round((i>>5)*255/7);palette[i*3+1]=Math.round(((i>>2)&7)*255/7);palette[i*3+2]=(i&3)*85;}
  const chunks=[Buffer.from('GIF89a'),word(width),word(height),Buffer.from([0xf7,0,0]),palette,Buffer.from([0x21,0xff,11]),Buffer.from('NETSCAPE2.0'),Buffer.from([3,1,0,0,0])];
  for(const frame of frames){
    const pixels=Buffer.from(frame.data,'base64');if(pixels.length!==width*height)throw Error('Invalid native preview frame');
    chunks.push(Buffer.from([0x21,0xf9,4,4]),word(Math.max(2,Math.round(frame.delay/10))),Buffer.from([0,0,0x2c]),word(0),word(0),word(width),word(height),Buffer.from([0,8]));
    const codes=[];for(let i=0;i<pixels.length;i++){if(i%200===0)codes.push(256);codes.push(pixels[i]);}codes.push(257);
    const bytes=Buffer.alloc(Math.ceil(codes.length*9/8));let bit=0;for(const code of codes){const p=bit>>3,b=bit&7;bytes[p]|=(code<<b)&255;if(p+1<bytes.length)bytes[p+1]|=code>>(8-b);bit+=9;}
    for(let i=0;i<bytes.length;i+=255){const block=bytes.subarray(i,i+255);chunks.push(Buffer.from([block.length]),block);}chunks.push(Buffer.from([0]));
  }
  chunks.push(Buffer.from([0x3b]));return Buffer.concat(chunks);
};
