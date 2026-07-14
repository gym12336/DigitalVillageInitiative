// Ephemeral probe: does 天地图 v2 search accept 9-digit specify (156530000)?
// Runs three variants with the same tk you already use in-browser, prints the raw response body.
// One-off — delete after debugging is done.

const tk = process.argv[2]
if (!tk) {
  console.error('Usage: node scripts/probe-tianditu-specify.mjs <TK>')
  process.exit(1)
}

const base = 'https://api.tianditu.gov.cn/v2/search'

async function probe(label, specifyValue) {
  const postStr = JSON.stringify({
    keyWord: '和平村',
    mapBound: '-180,-90,180,90',
    level: '12',
    queryType: '7',
    count: '20',
    ...(specifyValue == null ? {} : { specify: specifyValue }),
  })
  const url = `${base}?postStr=${encodeURIComponent(postStr)}&type=query&tk=${tk}`
  const res = await fetch(url)
  const body = await res.text()
  console.log(`\n=== ${label} (specify=${specifyValue ?? '<omitted>'}) ===`)
  console.log('HTTP', res.status, res.statusText)
  console.log(body.slice(0, 400))
}

await probe('A: 6-digit',  '530000')
await probe('B: 9-digit prefix 156',  '156530000')
await probe('C: omit specify',  null)
