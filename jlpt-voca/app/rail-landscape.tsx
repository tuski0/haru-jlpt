import type { Level } from '../lib/vocabulary';

const trains: Record<Level, { name: string; ink: string; sky: string; hills: string; sun: string }> = {
  N5: { name: '동네 노면전차', ink: '#28644e', sky: '#edf5df', hills: '#8fb69f', sun: '#ffd89b' },
  N4: { name: '해안 통근열차', ink: '#235a80', sky: '#e0f2fa', hills: '#82b8c4', sun: '#ffe1a0' },
  N3: { name: '파노라마 2층 열차', ink: '#8b432d', sky: '#fff0dd', hills: '#b0ac99', sun: '#ffc785' },
  N2: { name: '달빛 침대특급', ink: '#514782', sky: '#e8e7f8', hills: '#a19dbb', sun: '#fff0bc' },
  N1: { name: '은빛 고속열차', ink: '#186b68', sky: '#ddf2ee', hills: '#93b3aa', sun: '#ffdaa7' },
};

function Wheelsets({ at }: { at: number[] }) {
  return <g fill="#30394a">{at.map(x => <g key={x}><circle cx={x} cy="100" r="5"/><circle cx={x} cy="100" r="2" fill="#9da3a9"/></g>)}</g>;
}

function Windows({ at, y, width, height }: { at: number[]; y: number; width: number; height: number }) {
  return <g fill="#364c60">{at.map(x => <rect key={x} x={x} y={y} width={width} height={height} rx="1.4"/>)}</g>;
}

function Carriages({ level }: { level: Level }) {
  const outline = '#36404c';
  switch (level) {
    case 'N5': return <g>
      <Wheelsets at={[131, 171, 199, 239]}/>
      <path d="M145 64l9-9 10 7-7 2m-9-10 12-2" stroke={outline} strokeWidth="2"/>
      <path d="M119 65q0-3 8-3h45q7 0 8 3l5 7h-70Z" fill="#596b64"/>
      <path d="M113 76q0-7 7-7h59q6 0 6 7v22h-70q-4 0-4-4zm75-1q0-6 6-6h47q6 0 7 7v22h-60Z" fill="#f9df9f" stroke={outline} strokeWidth="2"/>
      <path d="M112 87h73v10h-73zm76 0h60v10h-60z" fill="#3d8065"/>
      <Windows at={[118,131,144,157,170,194,207,220,233]} y={74} width={9} height={10}/>
      <path d="M125 85v12m54-12v12m16-12v12" stroke={outline}/><circle cx="115" cy="91" r="2" fill="#fff0b0"/>
    </g>;
    case 'N4': return <g>
      <Wheelsets at={[105,153,182,234,262,311]}/>
      <path d="M96 71h54v-4h-54zm83 0h55v-4h-55z" fill="#748a96"/>
      <path d="M89 77q2-6 9-6h64v27H86zm77-6h78v27h-78zm82 0h75v27h-75z" fill="#f2f1e8" stroke={outline} strokeWidth="2"/>
      <path d="M87 87h75v5H87zm79 0h78v5h-78zm82 0h75v5h-75z" fill="#438bb0"/>
      <path d="M92 76h12v8H89z" fill="#334757"/>
      <Windows at={[109,123,140,172,186,206,220,252,266,285,299]} y={75} width={10} height={9}/>
      <path d="M121 75v22m15-22v22m68-22v22m14-22v22m63-22v22" stroke="#8597a1"/>
    </g>;
    case 'N3': return <g>
      <Wheelsets at={[110,165,199,262]}/>
      <path d="M89 89l6-10 10-4 12-13q4-4 10-4h39q8 0 10 7l5 10v23H89Zm96-15 8-13q2-4 8-4h53q9 0 12 7l5 10h17v24H185Z" fill="#fff0d0" stroke={outline} strokeWidth="2" strokeLinejoin="round"/>
      <path d="m103 78 17-15h18l-4 10-17 5Z" fill="#334c63"/>
      <Windows at={[142,154,196,210,224,238,252]} y={62} width={9} height={8}/>
      <path d="M94 81q33 0 42-7h39l4 4q-18-2-41-1-18 9-46 8zm92-8h84l7 5h-91z" fill="#c16e4a"/>
      <Windows at={[113,127,141,155,192,206,220,234,248,262]} y={81} width={10} height={7}/>
      <path d="M89 91h92v6H89zm96 0h103v6H185z" fill="#a55038"/><path d="M91 86h6" stroke="#f9cf64" strokeWidth="3"/>
    </g>;
    case 'N2': return <g>
      <Wheelsets at={[96,156,190,244,271]}/>
      <path d="M83 81q5-11 21-13h63v30H79zm88-13h80v30h-80zm84 0h66v30h-66z" fill="#655784" stroke={outline} strokeWidth="2"/>
      <path d="M89 78q4-5 13-6h12v9H86z" fill="#d5d9e6"/>
      <g fill="#f4d395">{[124,140,176,192,210,226,260,276,294,310].map(x=><rect key={x} x={x} y="73" width="9" height="9" rx="3"/>)}</g>
      <path d="M80 87h87m4 0h80m4 0h66" stroke="#e2bb7c" strokeWidth="2"/><path d="M79 94h88m4 0h80m4 0h66" stroke="#41445c" strokeWidth="3"/>
      <path d="M116 72v24m44-24v24m79-24v24" stroke="#aea1bd"/>
    </g>;
    case 'N1': return <g>
      <Wheelsets at={[117,165,194,248,279]}/>
      <path d="M62 94q5-5 20-8l27-7q20-16 44-16h24v34H68q-11 0-6-3Zm120-31h80v34h-80zm84 0h59v34h-59Z" fill="#f5f7ef" stroke={outline} strokeWidth="2"/>
      <path d="M105 81q24-16 42-15h10l-16 11z" fill="#304f5b"/>
      <path d="M65 93q57-9 72-9h40v4h-39q-32 0-71 7zm117-9h80v4h-80zm84 0h59v4h-59z" fill="#36978a"/>
      <Windows at={[157,169,190,204,218,232,246,271,285,299,313]} y={70} width={7} height={7}/>
    </g>;
  }
}

/** The visible route badge is the legend; decorative scenery never captures focus. */
export const trainRoute = (level: Level) => trains[level];

export default function RailLandscape({ level = 'N5' }: { level?: Level }) {
  const t = trainRoute(level);
  return <svg className="rail-landscape" data-train={level} viewBox="0 0 320 128" fill="none" aria-hidden="true">
    <circle cx="252" cy="32" r="21" fill={t.sun}/>
    {level === 'N2' ? <><circle cx="261" cy="25" r="19" fill={t.sky}/><path d="m190 19 1 3 3 1-3 1-1 3-1-3-3-1 3-1zm102 23 1 2 3 1-3 1-1 3-1-3-2-1 2-1z" fill="#787599"/></> :
      <path d="M166 41h52q-5-6-14-5-9-13-21-3-11-1-17 8Zm103-16h47q-4-6-10-5-8-11-18-1-10-2-19 6Z" fill="#fff" opacity=".78"/>}
    <path d="M32 116q56-26 94-25l54-31q8-5 15 0l31 19 58-37q7-4 12-1l24 13v65Z" fill={t.hills} opacity=".52"/>
    <path d="m257 60 27-18q7-4 12-1l13 8-11-2-6 4-8-4-8 7Z" fill="#fff" opacity=".8"/>
    <path d="M5 127q52-23 100-19 48-36 106-23 52-32 109-16v59Z" fill={t.hills}/>
    <path d="M44 105h276v5H44z" fill="#656c6c"/><path d="M55 110h265" stroke="#a6a796" strokeWidth="4" strokeDasharray="4 6"/>
    <g fill={t.hills} stroke="#616c71" strokeWidth="1.4" opacity=".9"><path d="M223 76V31h12m-18 6h14M95 85V54h12"/><path d="M95 54q66 2 128-23" fill="none" strokeWidth=".8"/></g>
    <Carriages level={level}/>
    <path d="M43 104h277" stroke="#394954" strokeWidth="1.7"/>
    <path d="M0 128q63-20 119-10 54 6 102-2 52-10 99 0v12Z" fill={t.ink} opacity=".42"/>
  </svg>;
}
