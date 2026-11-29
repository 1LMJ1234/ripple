/* A lyric selects whole building objects. It never clips letters across a facade. */
(function(root){
 'use strict';
 function sample(buildings,pixels,w,h,project){const result=new Uint8Array(buildings.length);for(let i=0;i<buildings.length;i++){const b=buildings[i],x=(b.min[0]+b.max[0])*.5,z=(b.min[2]+b.max[2])*.5,y=b.min[1]+(b.max[1]-b.min[1])*.7;let total=0;for(const [dx,dz,weight]of [[0,0,2],[-.22,0,1],[.22,0,1],[0,-.22,1],[0,.22,1]]){const p=project(x+dx*(b.max[0]-b.min[0]),y,z+dz*(b.max[2]-b.min[2]));if(!p||p.depth<=0)continue;const px=Math.floor((p.x*.5+.5)*w),py=Math.floor((.5-p.y*.5)*h);if(px>=0&&px<w&&py>=0&&py<h)total+=pixels[(py*w+px)*4]/255*weight;}const q=Math.max(0,Math.min(1,(total/6-.12)/.65));result[i]=Math.round(q*q*(3-2*q)*255);}return result;}
 const api={sample};if(typeof module==='object'&&module.exports)module.exports=api;else root.NarrativeBuildingLights=api;
})(typeof window==='object'?window:globalThis);
