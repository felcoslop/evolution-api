// Backport do PR evolution-foundation/evolution-api#2788 (Baileys WhiskeySockets/Baileys#2883)
// para a Evolution 2.3.7 (Baileys 7.0.0-rc.9).
//
// Desde set/2026 o WhatsApp manda stanzas <status> (atualizações de Status) que o Baileys
// rc.9 nunca confirma. ~50 min depois o servidor derruba a conexão ("stream errored out",
// ack class="status"); na reconexão o mesmo <status> volta sem ack e trava a fila de entrada:
// a instância fica "open", envia, mas não recebe mais nada (mensagens, votos, confirmações).
//
// Falha o build se a versão do Baileys ou os trechos-âncora não forem os esperados.
const fs = require('fs');
const path = require('path');

const root = path.resolve(process.argv[2] || '/evolution/node_modules/baileys');
const version = require(path.join(root, 'package.json')).version;
if (version !== '7.0.0-rc.9') throw new Error(`Baileys ${version}: patch feito para 7.0.0-rc.9`);

const file = path.join(root, 'lib/Socket/messages-recv.js');
let src = fs.readFileSync(file, 'utf8');
if (src.includes("ws.on('CB:status'")) {
    console.log('messages-recv.js já tem CB:status, nada a fazer');
    process.exit(0);
}

const replaceOnce = (anchor, replacement) => {
    const at = src.indexOf(anchor);
    if (at === -1 || src.indexOf(anchor, at + 1) !== -1) throw new Error(`âncora ausente ou repetida: ${anchor.slice(0, 70)}`);
    src = src.replace(anchor, replacement);
};

replaceOnce(
    '    const handleNotification = async (node) => {',
    '    const handleStatus = async (node) => {\n        await sendMessageAck(node);\n    };\n    const handleNotification = async (node) => {'
);
replaceOnce(
    "            ['notification', handleNotification]\n        ]);",
    "            ['notification', handleNotification],\n            ['status', handleStatus]\n        ]);"
);
replaceOnce(
    "    ws.on('CB:notification', async (node) => {\n        await processNode('notification', node, 'handling notification', handleNotification);\n    });",
    "    ws.on('CB:notification', async (node) => {\n        await processNode('notification', node, 'handling notification', handleNotification);\n    });\n    ws.on('CB:status', async (node) => {\n        await processNode('status', node, 'handling status', handleStatus);\n    });"
);

fs.writeFileSync(file, src);
console.log('Baileys rc.9: stanzas <status> agora recebem ack');
