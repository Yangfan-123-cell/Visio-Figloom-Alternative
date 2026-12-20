import type { ReactNode } from 'react'

export type GlyphKind =
  | 'landscape'
  | 'maps'
  | 'tokens'
  | 'network'
  | 'matrix'
  | 'bars'
  | 'cube'
  | 'database'
  | 'vector'
  | 'layers'
  | 'document'
  | 'snow'
  | 'flame'

type GlyphProps = { kind: GlyphKind; w: number; h: number; color: string }

// 直接写入混合后的颜色，跨浏览器导出时不依赖 CSS 变量或滤镜。
function tint(color: string, amount: number) {
  const hex = color.slice(1)
  const rgb = Number.parseInt(hex.length === 3 ? hex.replace(/./g, '$&$&') : hex, 16)
  const channels = [16, 8, 0].map((shift) =>
    Math.round(((rgb >> shift) & 255) * (1 - Math.abs(amount)) + 255 * Math.max(0, amount)),
  )
  return `rgb(${channels.join(',')})`
}

// 画面边界由天空和湖面的外轮廓直接构成，重复插入时不需要分配 clipPath ID。
function AlpineLake() {
  return (
    <g stroke="none">
      <rect width="168" height="128" rx="11" fill="#79c1f1" />
      <path fill="#a3dbfb" d="M0 30Q66 22 168 30V76H0Z" />
      <circle cx="118" cy="24" r="18" fill="#fff4ce" opacity=".25" />
      <circle cx="118" cy="24" r="12" fill="#ffe6a1" />
      <path
        fill="#f5fbff"
        d="M7 23q3-5 10-4a8 8 0 0 1 15-1q8-2 12 5ZM126 36q3-4 8-3a7 7 0 0 1 13-2q9-1 11 5ZM45 12q7-7 21 0Z"
      />
      <path fill="#88abcf" d="M0 34L10 41 24 30 43 46 65 31 91 44 112 39 119 46 148 22 168 38V86H0Z" />
      <path
        fill="#f6fcff"
        d="M10 41L24 30 43 46 29 39 28 42 23 36ZM119 46L148 22 168 38 155 33 156 37 148 30 142 39 139 37Z"
      />
      <path fill="#527db0" d="M6 76L42 39 53 42 78 10 93 28 98 29 128 64 142 77Z" />
      <path fill="#a9cce4" d="M6 76L42 39 53 42 78 10 65 42 69 40 58 60 32 71Z" />
      <path
        fill="#fbffff"
        d="M24 58L42 39 53 42 78 10 93 28 98 29 117 52 98 40 99 46 84 30 89 46 78 33 69 51 72 33 55 58 57 48 46 53 43 47Z"
      />
      <path fill="#cce4f4" d="M78 10L93 28 98 29 107 40 95 35 95 40 85 29 88 37Z" />
      <path fill="#3f7496" d="M76 82L118 49 124 51 140 36 157 54 168 49V86Z" />
      <path fill="#e9f6fe" d="M108 57L118 49 124 51 140 36 157 54 141 45 135 55 136 47 123 56 118 53Z" />
      <path fill="#368393" d="M0 47L20 56 28 56 48 67 58 66 88 80 126 67 168 53V90H0Z" />
      <path fill="#64d4d0" d="M0 80H168V117Q168 128 157 128H11Q0 128 0 117Z" />
      <path fill="#9ce6e3" d="M41 80H144L114 86 123 88 104 91 94 93 83 103 76 96 65 94 72 91 45 88Z" />
      <path
        fill="#2fb2b5"
        d="M0 98L53 102 24 105 82 111 130 107 104 103 168 95V117Q168 128 157 128H11Q0 128 0 117Z"
      />
      <path
        fill="none"
        stroke="#d7ffff"
        strokeWidth="1.6"
        strokeLinecap="round"
        d="M47 85h36m4 0h10m-35 4h15m8 3h25m-57 6h28m27 1h19m-57 5h18m-44 4h12m25 9h37"
      />
      <path fill="#17596a" d="M0 62L70 81 36 84 51 90 0 94ZM168 56L147 69 103 81 138 83 128 88 168 91Z" />
      <path fill="#0b4351" d="M0 83L26 94 46 101 0 103ZM168 84L126 97 168 96Z" />
      {[
        [9.25, 91, 46],
        [18, 92, 35],
        [26, 94, 24],
        [34, 80, 21],
        [44, 80, 15],
        [51, 80, 10],
        [129, 81, 14],
        [138, 80, 20],
        [147, 84, 31],
        [153, 90, 26],
        [159, 91, 44],
      ].map(([x, y, size]) => (
        <path
          key={x}
          transform={`translate(${x} ${y}) scale(${size / 40})`}
          fill={size > 22 ? '#0b4351' : '#17596a'}
          d="M0-40L-4-25H-2L-6-15H-3L-8-4H-1V0H1V-4H8L3-15H6L2-25H4Z"
        />
      ))}
    </g>
  )
}

const heat = [
  [9, 4, 2, 1, 4, 1],
  [4, 9, 6, 1, 2, 3],
  [2, 5, 8, 2, 1, 2],
  [3, 1, 2, 9, 5, 4],
  [2, 3, 1, 6, 8, 6],
  [1, 3, 1, 3, 5, 9],
].flatMap((row, y) => row.map((value, x) => ({ value, x: 17 * x, y: 17 * y })))

const network = [3, 4, 4, 2].map((count, layer) =>
  Array.from({ length: count }, (_, i) => ({ x: 8 + 28 * layer, y: 45 + 24 * (i - (count - 1) / 2) })),
)

export function Glyph({ kind, w, h, color }: GlyphProps) {
  const tone = (amount: number) => tint(color, amount)
  const frame = (width: number, height: number, children: ReactNode) => (
    <g
      transform={`scale(${w / width} ${h / height})`}
      fill="none"
      stroke={color}
      strokeWidth="2.4"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {children}
    </g>
  )

  switch (kind) {
    case 'landscape':
      return frame(168, 128, <AlpineLake />)
    case 'maps':
      return frame(
        100,
        96,
        [2, 1, 0].map((i) => (
          <g key={i} transform={`translate(${2 + 18 * i} ${18 - 8 * i}) skewY(12)`}>
            <rect width="60" height="63" rx="2" fill={tone(0.72 - i * 0.16)} fillOpacity=".89" />
            <path
              d="M12 0V63M24 0V63M36 0V63M48 0V63M0 12.6H60M0 25.2H60M0 37.8H60M0 50.4H60"
              strokeWidth="1.4"
              opacity=".66"
            />
          </g>
        )),
      )
    case 'tokens':
      return frame(
        122,
        52,
        ['1', '2', '…', 'n'].map((label, i) => (
          <g key={label} transform={`translate(${1 + i * 31.5} 1)`}>
            <rect width="25.5" height="50" rx="5" strokeWidth="1.6" fill={tone(0.8)} />
            <text
              x="12.75"
              y={i === 2 ? 28 : 31}
              textAnchor="middle"
              fontFamily="Times New Roman, serif"
              fontSize="20"
              fontWeight="normal"
              fill={tone(-0.38)}
              stroke="none"
            >
              {i === 2 ? (
                label
              ) : (
                <>
                  <tspan fontStyle="italic">E</tspan>
                  <tspan dy="4" fontSize="14" fontStyle={i === 3 ? 'italic' : 'normal'}>
                    {label}
                  </tspan>
                </>
              )}
            </text>
          </g>
        )),
      )
    case 'network':
      return frame(
        100,
        90,
        <>
          {network.slice(1).map((layer, i) => (
            <path
              key={layer[0].x}
              opacity=".59"
              strokeWidth="1.6"
              d={layer.flatMap((b) => network[i].map((a) => `M${a.x} ${a.y}L${b.x} ${b.y}`)).join('')}
            />
          ))}
          {network.flatMap((layer, i) =>
            layer.map((p) => (
              <circle
                key={`${p.x}-${p.y}`}
                cx={p.x}
                cy={p.y}
                r="6.5"
                strokeWidth="2.2"
                fill={tone([0.86, 0.56, 0.56, 0.17][i])}
              />
            )),
          )}
        </>,
      )
    case 'matrix':
      return frame(
        100,
        100,
        heat.map(({ value, x, y }) => (
          <rect
            key={`${x}-${y}`}
            x={x}
            y={y}
            width="15"
            height="15"
            rx="2"
            stroke="none"
            fill={tone(1 - value / 9)}
          />
        )),
      )
    case 'bars':
      return frame(
        100,
        82,
        <>
          <path stroke="#d3dee4" strokeWidth="1.3" strokeDasharray="3 4" d="M3 20H98M3 40H98M3 60H98" />
          {[26, 46, 71, 37, 16].map((height, i) => (
            <rect
              key={height}
              x={9 + i * 18}
              y={80 - height}
              width="12"
              height={height}
              rx="2"
              stroke="none"
              fill={tone(0.57 - height * 0.008)}
            />
          ))}
          <path stroke="#53627a" strokeWidth="2" d="M2 2V80H99" />
        </>,
      )
    case 'cube':
      return frame(
        100,
        100,
        <>
          <path fill={tone(0.8)} d="M2 25L50 2 98 25 50 48Z" />
          <path fill={tone(0.55)} d="M2 25L50 48V98L2 75Z" />
          <path fill={tone(0.25)} d="M50 48L98 25V75L50 98Z" />
          <path
            strokeWidth="1.5"
            d="M18 83V33L66 10M34 90V40L82 17M82 83V33L34 10M66 90V40L18 17M2 42L50 65 98 42M2 58L50 81 98 58"
          />
        </>,
      )
    case 'database':
      return frame(
        88,
        100,
        <>
          {[48, 25, 2].map((y, i) => (
            <path
              key={y}
              transform={`translate(2 ${y})`}
              fill={tone(0.49 + 0.11 * i)}
              d="M0 13V37C0 54 84 54 84 37V13Z"
            />
          ))}
          <ellipse cx="44" cy="15" rx="42" ry="13" fill={tone(0.87)} />
        </>,
      )
    case 'vector':
      return frame(
        30,
        100,
        [3, 8, 5, 2, 9, 6].map((v, i) => (
          <rect key={v} y={i * 17} width="30" height="15" rx="3" stroke="none" fill={tone(1 - v / 9)} />
        )),
      )
    case 'layers':
      return frame(
        100,
        100,
        [2, 1, 0].map((i) => (
          <rect
            key={i}
            x={2 + 9 * i}
            y={20 - 9 * i}
            width="78"
            height="78"
            rx="7"
            fill={tone(0.81 - 0.22 * i)}
            strokeWidth="2.8"
          />
        )),
      )
    case 'document':
      return frame(
        80,
        100,
        <>
          <path fill="white" d="M8 2H54L78 26V92Q78 98 72 98H8Q2 98 2 92V8Q2 2 8 2Z" />
          <path fill={tone(0.66)} d="M54 2V21Q54 26 59 26H78Z" />
          <path strokeWidth="5" d="M15 25H38" />
          <path strokeWidth="3.6" d="M15 43H64M15 56H64M15 69H64M15 82H45" />
        </>,
      )
    case 'snow':
      return frame(
        100,
        100,
        [0, 60, 120, 180, 240, 300].map((deg) => (
          <path
            key={deg}
            transform={`rotate(${deg} 50 50)`}
            strokeWidth="7"
            d="M50 50V4M37 13L50 25 63 13M50 31L66.45 40.5"
          />
        )),
      )
    case 'flame':
      return frame(
        90,
        100,
        <>
          <path
            stroke="none"
            fill={color}
            d="M43 100C-5 97-12 53 21 24Q18 37 28 42Q46 26 32 0Q63 8 68 42L76 33C101 70 82 100 43 100Z"
          />
          <path
            stroke="none"
            fill={tone(0.72)}
            d="M45 100Q16 95 33 67L37 77Q50 66 46 50C74 76 66 96 45 100Z"
          />
        </>,
      )
  }
}
