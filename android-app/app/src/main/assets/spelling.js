(() => {
  "use strict";
  const normalize=s=>s.trim().toLowerCase().replace(/\s+/g," ").replace(/[’‘]/g,"'");
  // Align edits so an omitted letter does not mark the entire suffix wrong.
  function align(input,target){
    const a=Array.from(normalize(input)), b=Array.from(normalize(target));
    const d=Array.from({length:a.length+1},(_,i)=>[i]);
    d[0]=Array.from({length:b.length+1},(_,i)=>i);
    for(let i=1;i<=a.length;i++) for(let j=1;j<=b.length;j++){
      d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+Number(a[i-1]!==b[j-1]));
    }
    const edits=[];
    let i=a.length,j=b.length;
    while(i||j){
      if(i && j && d[i][j]===d[i-1][j-1]+Number(a[i-1]!==b[j-1])){
        const x=a[--i],y=b[--j];
        edits.push({kind:x===y?"ok":"change",x,y});
      }else if(i && d[i][j]===d[i-1][j]+1){
        edits.push({kind:"extra",x:a[--i],y:""});
      }else edits.push({kind:"missing",x:"",y:b[--j]});
    }
    return edits.reverse();
  }
  function direction(dx,dy){
    return Math.abs(dx)>=60 && Math.abs(dx)>1.5*Math.abs(dy) ? Math.sign(dx) : 0;
  }
  window.Spelling={align,normalize,direction};
})();
