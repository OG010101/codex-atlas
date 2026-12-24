'use strict';
// Координаты заданы относительно центра синей плитки.
function clockLayout(count,compact=false){
  const hub={x:0,y:0,w:compact?344:404,h:448,tone:'blue'};
  const cards=[hub], gap=72, w=344,h=268;
  let previous=0,step=0,lastSlots=0;
  for(let i=0;i<count;){
    const slots=i===12&&count>24?Math.min(20,count-i):12;
    const ring=Array.from({length:Math.min(slots,count-i)},(_,j)=>{
      const a=j*2*Math.PI/slots;
      return {dx:Math.sin(a),dy:-Math.cos(a),w,h};
    });
    // Для двух циферблатов берём расстояние между соседями первого кольца.
    // Если число лучей меняется, учитываем диагональ только самих чатов с зазором.
    const aligned=lastSlots===12&&slots===12;
    let r=previous?previous+(aligned?step:Math.hypot(w+gap,h+gap)):0;
    function separate(a,b,x,y){
      return Math.min(((a.w+b.w)/2+gap)/Math.abs(x),((a.h+b.h)/2+gap)/Math.abs(y));
    }
    for(const [j,c] of ring.entries()){
      r=Math.max(r,separate(c,hub,c.dx,c.dy));
      for(const b of ring.slice(0,j)) r=Math.max(r,separate(c,b,c.dx-b.dx,c.dy-b.dy));
    }
    if(aligned){
      for(const c of ring)r=Math.max(r,previous+separate(c,c,c.dx,c.dy));
    }
    if(!previous){
      r=Math.ceil(r);
      step=2*r*Math.sin(Math.PI/slots);
    }
    previous=r;lastSlots=slots;
    for(const c of ring){
      const index=cards.length-1;
      cards.push({x:previous*c.dx,y:previous*c.dy,w,h,tone:index===0?'green':index<=Math.floor(count/2)?'yellow':'neutral'});
    }
    i+=ring.length;
  }
  return cards;
}
if(typeof module!=='undefined')module.exports=clockLayout;
