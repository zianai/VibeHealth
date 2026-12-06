// 真实安装测试的驱动：经 Chromium 调试端口与已经安装的 VibeHealth 对话。
// 应用要用 --remote-debugging-port=<端口> 启动。驱动只在页面里求值和点击（走页面自己的事件处理，
// 不经过系统鼠标键盘），不触碰主进程。
//
//   node release/qa/drive.cjs targets [--port 9333]
//   node release/qa/drive.cjs eval   --page pet|panel|main|settings --code "<表达式>" [--port 9333]
//   node release/qa/drive.cjs click  --page <页面> --selector "<选择器>" [--port 9333]
//   node release/qa/drive.cjs wait   --page <页面> --code "<返回真值的表达式>" [--timeout 10000] [--port 9333]
//   node release/qa/drive.cjs shot   --page <页面> --out <文件.png> [--port 9333]
//
// 表达式可以是 Promise，驱动会等它落定再返回值。
const fs = require('fs')

const PAGES = { pet: /\/src\/pet\.html$/, panel: /\/src\/panel\.html$/, main: /\/app\/app\.html$/, settings: /\/src\/settings\.html$/ }

function parse(argv) {
  const [command, ...rest] = argv
  const options = {}
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].startsWith('--')) options[rest[i].slice(2)] = rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : true
  }
  return { command, options }
}

async function targets(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`)
  if (!response.ok) throw new Error(`the app is not listening on 127.0.0.1:${port} (HTTP ${response.status}) — start it with --remote-debugging-port=${port}`)
  const targets = await response.json()
  return targets.filter((target) => target.type === 'page')
}

async function connect(url) {
  const socket = new WebSocket(url)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = () => reject(new Error(`cannot connect to ${url}`))
  })
  let next = 0
  const pending = new Map()
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data)
    const waiter = pending.get(message.id)
    if (!waiter) return
    pending.delete(message.id)
    if (message.error) waiter.reject(new Error(message.error.message))
    else waiter.resolve(message.result)
  }
  return {
    send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = ++next
        pending.set(id, { resolve, reject })
        socket.send(JSON.stringify({ id, method, params }))
      })
    },
    close() { socket.close() },
  }
}

async function withPage(port, page, run) {
  const pattern = PAGES[page]
  if (!pattern) throw new Error(`unknown page "${page}"; use one of ${Object.keys(PAGES).join(', ')}`)
  const list = await targets(port)
  const target = list.find((item) => pattern.test(new URL(item.url).pathname))
  if (!target) throw new Error(`no ${page} page among: ${list.map((item) => item.url).join(', ') || '(no pages)'}`)
  const session = await connect(target.webSocketDebuggerUrl)
  try {
    return await run(session, target)
  } finally {
    session.close()
  }
}

async function evaluate(session, code) {
  const reply = await session.send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true })
  if (reply.exceptionDetails) {
    const detail = reply.exceptionDetails.exception?.description || reply.exceptionDetails.text
    throw new Error(`the page threw: ${detail}`)
  }
  return reply.result.value
}

async function main() {
  const { command, options } = parse(process.argv.slice(2))
  const port = Number(options.port || process.env.VIBEHEALTH_DEBUG_PORT || 9333)
  if (command === 'targets') {
    for (const target of await targets(port)) console.log(`${target.type}\t${target.title}\t${target.url}`)
    return
  }
  if (command === 'eval') {
    console.log(JSON.stringify(await withPage(port, options.page, (session) => evaluate(session, options.code))))
    return
  }
  if (command === 'click') {
    const result = await withPage(port, options.page, (session) => evaluate(session,
      `(() => { const el = document.querySelector(${JSON.stringify(options.selector)}); if (!el) return 'missing'; el.click(); return 'clicked' })()`))
    console.log(result)
    return
  }
  if (command === 'wait') {
    const deadline = Date.now() + Number(options.timeout || 10000)
    for (;;) {
      const value = await withPage(port, options.page, (session) => evaluate(session, options.code)).catch(() => null)
      if (value) {
        console.log(JSON.stringify(value))
        return
      }
      if (Date.now() > deadline) throw new Error(`timed out waiting on ${options.page}: ${options.code}`)
      await new Promise((resolve) => setTimeout(resolve, 150))
    }
  }
  if (command === 'shot') {
    const png = await withPage(port, options.page, async (session) => {
      const reply = await session.send('Page.captureScreenshot', { format: 'png' })
      return reply.data
    })
    fs.writeFileSync(options.out, Buffer.from(png, 'base64'))
    console.log(options.out)
    return
  }
  throw new Error('usage: drive.cjs targets | eval | click | wait | shot  (see the comment at the top of this file)')
}

main().catch((error) => {
  console.error(String(error && error.message || error))
  process.exit(1)
})
