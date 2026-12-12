const dgram = require('node:dgram')

const request = Buffer.from('\xff\xff\xff\xffTSource Engine Query\0', 'latin1')

function parseInfo(packet) {
  if (packet.length < 6 || packet.readInt32LE() !== -1) return
  const legacy = packet[4] === 0x6d
  if (!legacy && packet[4] !== 0x49) return
  let offset = legacy ? 5 : 6
  const fields = []
  // Original GoldSrc replies include an address before the server name.
  for (let i = 0; i < (legacy ? 5 : 4); i++) {
    const end = packet.indexOf(0, offset)
    if (end < 0) return
    fields.push(packet.toString('utf8', offset, end))
    offset = end + 1
  }
  if (!legacy) offset += 2 // Steam app ID
  if (fields.at(-2) !== 'cstrike' || packet.length < offset + 2) return
  return { name: fields.at(-4), map: fields.at(-3), players: packet[offset], slots: packet[offset + 1] }
}

function parsePlayers(packet) {
  if (packet.length < 6 || packet.readInt32LE() !== -1 || packet[4] !== 0x44) return
  const players = []
  let offset = 6
  for (let i = 0; i < packet[5]; i++) {
    const end = packet.indexOf(0, offset + 1)
    if (end < 0 || end + 9 > packet.length) return
    const seconds = packet.readFloatLE(end + 5)
    if (!Number.isFinite(seconds)) return
    players.push({
      name: packet.toString('utf8', offset + 1, end),
      score: packet.readInt32LE(end + 1), seconds: Math.floor(seconds)
    })
    offset = end + 9
  }
  return players
}

function queryPlayers(port) {
  return exchange(port, Buffer.from('ffffffff55', 'hex'), parsePlayers, Buffer.alloc(4, 255))
}

function query(port) {
  return exchange(port, request, parseInfo, Buffer.alloc(0))
}

function exchange(port, prefix, parse, initial) {
  return new Promise(resolve => {
    const socket = dgram.createSocket('udp4')
    const timer = setTimeout(finish, 850)
    let challenged = false
    function finish(info) {
      clearTimeout(timer)
      socket.close()
      resolve(info)
    }
    socket.on('error', () => finish())
    socket.on('message', packet => {
      if (!challenged && packet.length === 9 && packet.readInt32LE() === -1 && packet[4] === 0x41) {
        challenged = true
        socket.send(Buffer.concat([prefix, packet.subarray(5)]))
        return
      }
      const info = parse(packet)
      if (info) finish(info)
    })
    socket.connect(port, '127.0.0.1', () => socket.send(Buffer.concat([prefix, initial])))
  })
}

function checkPort(port, lan) {
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket('udp4')
    socket.once('error', () => {
      socket.close()
      reject(Error(`UDP port ${port} is unavailable. Choose another port in Settings.`))
    })
    socket.bind(port, lan ? '0.0.0.0' : '127.0.0.1', () => socket.close(resolve))
  })
}

module.exports = { parseInfo, parsePlayers, query, queryPlayers, checkPort }
