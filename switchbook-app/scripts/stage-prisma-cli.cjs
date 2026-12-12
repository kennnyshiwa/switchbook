#!/usr/bin/env node
// Copies the Prisma CLI and its runtime dependency closure out of node_modules
// into <dest>/node_modules, so the runner image can run `prisma migrate deploy`
// from the locked local version without a global npm install.
const fs = require('node:fs')
const path = require('node:path')

const dest = path.resolve(process.argv[2] || '')
if (!process.argv[2]) throw new Error('usage: stage-prisma-cli.cjs <dest>')
const root = path.resolve('node_modules')

function resolvePackage(from, name) {
  for (let dir = from; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'node_modules', name)
    if (fs.existsSync(path.join(candidate, 'package.json'))) return candidate
    if (path.dirname(dir) === dir) return null
  }
}

const packages = new Set()
function walk(dir) {
  if (packages.has(dir)) return
  packages.add(dir)
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  for (const name of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
    const resolved = resolvePackage(dir, name)
    if (resolved) walk(resolved)
  }
}

walk(path.join(root, 'prisma'))
for (const dir of packages) {
  const target = path.join(dest, 'node_modules', path.relative(root, dir))
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.cpSync(dir, target, { recursive: true, dereference: false })
}
fs.mkdirSync(path.join(dest, 'node_modules', '.bin'), { recursive: true })
fs.symlinkSync('../prisma/build/index.js', path.join(dest, 'node_modules', '.bin', 'prisma'))
console.log('staged ' + packages.size + ' packages into ' + dest)
