/* 25 locally available font stacks, 25 visual templates and 25 text transitions. */
(() => {
  const fonts = [
    ['open-sans','Open Sans','"Open Sans",Arial,sans-serif'],
    ['cantarell','Cantarell','Cantarell,"Segoe UI",sans-serif'],
    ['comfortaa','Comfortaa','Comfortaa,"Trebuchet MS",sans-serif'],
    ['noto-sans','Noto Sans','"Noto Sans",Arial,sans-serif'],
    ['noto-serif','Noto Serif','"Noto Serif",Georgia,serif'],
    ['adwaita-sans','Adwaita Sans','"Adwaita Sans","Segoe UI",sans-serif'],
    ['adwaita-mono','Adwaita Mono','"Adwaita Mono","Courier New",monospace'],
    ['liberation-sans','Liberation Sans','"Liberation Sans",Arial,sans-serif'],
    ['liberation-serif','Liberation Serif','"Liberation Serif",Georgia,serif'],
    ['liberation-mono','Liberation Mono','"Liberation Mono","Courier New",monospace'],
    ['nimbus-sans','Nimbus Sans','"Nimbus Sans",Arial,sans-serif'],
    ['nimbus-roman','Nimbus Roman','"Nimbus Roman",Georgia,serif'],
    ['nimbus-mono','Nimbus Mono PS','"Nimbus Mono PS","Courier New",monospace'],
    ['bitstream-charter','Bitstream Charter','"Bitstream Charter",Georgia,serif'],
    ['caladea','Caladea','Caladea,Georgia,serif'],
    ['carlito','Carlito','Carlito,Calibri,sans-serif'],
    ['free-sans','FreeSans','FreeSans,Arial,sans-serif'],
    ['hack','Hack','Hack,"Courier New",monospace'],
    ['urw-bookman','URW Bookman','"URW Bookman",Georgia,serif'],
    ['courier-10','Courier 10 Pitch','"Courier 10 Pitch","Courier New",monospace'],
    ['droid-sans','Droid Sans','"Droid Sans",Arial,sans-serif'],
    ['stix-two','STIX Two Text','"STIX Two Text",Georgia,serif'],
    ['arial','Arial','Arial,"Liberation Sans",sans-serif'],
    ['trebuchet','Trebuchet MS','"Trebuchet MS",Arial,sans-serif'],
    ['impact','Impact','Impact,"Arial Narrow",sans-serif']
  ].map(([id,label,stack])=>({id,label,stack}));

  const templates = [
    {id:'clasico',label:'Negro clásico',mode:'classic',fg:'#ffffff',secondary:'#eeeeee',accent:'#f05a48',align:'left',decor:'grid',tint:['#10151f','#1b2430'],scale:1},
    {id:'neon',label:'Neón',mode:'neon',fg:'#f7ffff',secondary:'#ff71c7',accent:'#39f2ef',align:'center',decor:'frame',tint:['#062a43','#461d55'],scale:1.03},
    {id:'cuaderno',label:'Cuaderno',mode:'paper',fg:'#202833',secondary:'#bd4545',accent:'#cf5050',align:'left',decor:'paper',tint:['#f4efdf','#fffaf0'],scale:.97},
    {id:'tiktok',label:'Subtítulo',mode:'subtitle',fg:'#111111',secondary:'#ffe85e',accent:'#ffffff',align:'center',decor:'lower-box',tint:['#111111','#111111'],scale:.91},
    {id:'poster',label:'Póster',mode:'poster',fg:'#ffffff',secondary:'#f5df61',accent:'#f5df61',align:'left',decor:'poster-bar',tint:['#35150f','#180f12'],scale:1.12,upper:true},
    {id:'cine',label:'Cine',mode:'cinema',fg:'#ffffff',secondary:'#f0dfbd',accent:'#e7c990',align:'center',decor:'film',tint:['#0f1d24','#351a25'],scale:.94},
    {id:'tarjeta',label:'Tarjeta',mode:'card',fg:'#1c2028',secondary:'#68717e',accent:'#8657dc',align:'left',decor:'card',tint:['#25243a','#40344f'],scale:.94},
    {id:'vibrante',label:'Color vibrante',mode:'vibrant',fg:'#ffffff',secondary:'#fff7da',accent:'#ffd84d',align:'center',decor:'spot',tint:['#ff3d76','#7135ef'],scale:1.04},
    {id:'editorial',label:'Editorial',mode:'custom',fg:'#fffaf0',secondary:'#ead9b7',accent:'#e4b750',align:'left',decor:'editorial',tint:['#573c2e','#111b24'],scale:1.02},
    {id:'magazine',label:'Revista',mode:'custom',fg:'#fffdf8',secondary:'#e9ecef',accent:'#ef684d',align:'left',decor:'corner',tint:['#9d3d2b','#1b3040'],scale:1.06,upper:true},
    {id:'monocromo',label:'Monocromo',mode:'custom',fg:'#ffffff',secondary:'#c9c9c9',accent:'#ffffff',align:'center',decor:'frame',tint:['#515151','#131313'],scale:.98},
    {id:'retro',label:'Retro cálido',mode:'custom',fg:'#fff4dc',secondary:'#f0cc98',accent:'#ef9557',align:'center',decor:'scanlines',tint:['#a64e34','#382637'],scale:1.02},
    {id:'pastel',label:'Pastel suave',mode:'custom',fg:'#211e2c',secondary:'#574d64',accent:'#dc6697',align:'center',decor:'soft-card',tint:['#f0a8bb','#c0a7ee'],scale:.94},
    {id:'solar',label:'Solar',mode:'custom',fg:'#fffbed',secondary:'#ffe6b7',accent:'#ffd15d',align:'left',decor:'sunburst',tint:['#dd642e','#33202b'],scale:1.06},
    {id:'bosque',label:'Bosque',mode:'custom',fg:'#f4ffe9',secondary:'#d7ebc6',accent:'#a6d675',align:'left',decor:'rings',tint:['#245c44','#10242c'],scale:.98},
    {id:'oceano',label:'Océano',mode:'custom',fg:'#f0fbff',secondary:'#c6e9fa',accent:'#51d6dc',align:'center',decor:'waves',tint:['#087d96','#20205b'],scale:1.02},
    {id:'berry',label:'Berry',mode:'custom',fg:'#fff5fb',secondary:'#f6d7ee',accent:'#fa78ba',align:'center',decor:'dots',tint:['#8d285e','#321b50'],scale:1.03},
    {id:'ember',label:'Brasa',mode:'custom',fg:'#fff5e9',secondary:'#ffd2ab',accent:'#ff814f',align:'left',decor:'diagonal',tint:['#b54725','#251823'],scale:1.08},
    {id:'terminal',label:'Terminal',mode:'custom',fg:'#baffc4',secondary:'#ddffe1',accent:'#7af79c',align:'left',decor:'terminal',tint:['#123b27','#07130e'],scale:.91},
    {id:'comic',label:'Cómic',mode:'custom',fg:'#ffffff',secondary:'#fff5a2',accent:'#f5d834',align:'center',decor:'halftone',tint:['#315ed0','#552f9d'],scale:1.1,upper:true},
    {id:'outline',label:'Contorno',mode:'custom',fg:'#ffffff',secondary:'#ffe1ef',accent:'#ff4d99',align:'center',decor:'outline',tint:['#4b2368','#101827'],scale:1.05},
    {id:'cristal',label:'Cristal',mode:'custom',fg:'#f7fcff',secondary:'#dae9ff',accent:'#83caff',align:'center',decor:'glass',tint:['#31536f','#1b2545'],scale:.98},
    {id:'minimal',label:'Minimal',mode:'custom',fg:'#ffffff',secondary:'#d8dbe2',accent:'#f2f2f2',align:'left',decor:'minimal',tint:['#1e2229','#0a0b0d'],scale:.93},
    {id:'vhs',label:'VHS',mode:'custom',fg:'#ffffff',secondary:'#c4ffff',accent:'#ff68d1',align:'left',decor:'vhs',tint:['#203a75','#351449'],scale:1.04},
    {id:'duotono',label:'Duotono',mode:'custom',fg:'#fff9e9',secondary:'#ffd2c7',accent:'#f3c84c',align:'center',decor:'duotone',tint:['#bd3e5e','#214c88'],scale:1.02}
  ];

  const transitions = [
    ['fade-up','Fundido hacia arriba'],['fade-down','Fundido hacia abajo'],['slide-left','Deslizar desde izquierda'],['slide-right','Deslizar desde derecha'],['zoom-in','Acercar'],
    ['zoom-out','Alejar'],['pop','Pop'],['bounce-up','Rebote'],['rotate-in','Giro de entrada'],['flip-horizontal','Giro horizontal'],
    ['flip-vertical','Giro vertical'],['blur-in','Desenfoque'],['wipe-left','Barrido izquierda'],['wipe-right','Barrido derecha'],['wipe-up','Barrido arriba'],
    ['wipe-down','Barrido abajo'],['glitch','Glitch'],['neon-pulse','Pulso neón'],['typewriter','Máquina de escribir'],['drop-in','Caída'],
    ['elastic','Elástico'],['tracking','Espaciado'],['mask-center','Máscara central'],['swing','Péndulo'],['stamp','Sello']
  ].map(([id,label])=>({id,label}));

  window.ReelPresets=Object.freeze({fonts,templates,transitions,fontById:Object.fromEntries(fonts.map(x=>[x.id,x])),templateById:Object.fromEntries(templates.map(x=>[x.id,x])),transitionById:Object.fromEntries(transitions.map(x=>[x.id,x]))});
})();
