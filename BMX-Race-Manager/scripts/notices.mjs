import { readFileSync, writeFileSync, existsSync } from 'node:fs'
const deps = [
  '@fontsource-variable/manrope',
  '@fontsource/oswald',
  'react',
  'react-dom',
  'scheduler',
  'exceljs',
  'lucide-react',
]
const texts = deps.map((name) => {
  const root = 'node_modules/' + name + '/'
  const file = ['LICENSE', 'LICENSE.md', 'LICENSE.txt'].find((x) => existsSync(root + x))
  if (!file) throw new Error(name)
  return name + '\n' + readFileSync(root + file, 'utf8')
})
writeFileSync('dist/NOTICE.txt', texts.join('\n\n'))
