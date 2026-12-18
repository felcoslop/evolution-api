# Evolution API 2.3.7 — correções (fork felcoslop)

Branch `tizap/2.3.7-fixes`: a Evolution API **2.3.7** oficial com duas correções validadas em
produção em 18/12/2026 (3 instâncias Baileys, PostgreSQL + Redis). Nada além disso foi alterado.

Imagem: `ghcr.io/felcoslop/evolution-api-pro:2.3.7` (gerada pelo workflow
`.github/workflows/tizap-fixes-image.yml` a cada push neste branch).

## 1. App state: arquivar, fixar, marcar como lida, etiquetas e contatos

**Sintoma.** `POST /chat/archiveChat` responde `{"archived": true}`, mas a conversa nunca é
arquivada no celular. O mesmo vale para qualquer alteração de estado (fixar, marcar como lida,
etiquetas do Business, contatos). Com `LOG_BAILEYS=debug`:

```
resyncing regular_low from v0
failed to sync state from version, removing and trying from scratch
  Error: Invalid patch mac / error:1C800064:Provider routines::bad decrypt
```

**Causa.** A `app-state-sync-key` é salva com `keyData` em base64 (o `toJSON` do protobuf roda
antes do `BufferJSON.replacer`). Os armazenamentos de sessão da Evolution (Prisma, Redis e
provider) recriam a chave com `proto.Message.AppStateSyncKeyData.create(value)`, que **não**
converte o base64 em bytes. O Baileys deriva as chaves de criptografia a partir do texto:
a sincronização falha e os patches enviados (ex.: arquivar) saem cifrados com a chave errada.
O servidor aceita; o celular não consegue ler e descarta.

**Correção.** `fromObject(value)` (faz a conversão), como no `useMultiFileAuthState` do próprio
Baileys. Arquivos: `src/utils/use-multi-file-auth-state-{prisma,redis-db,provider-files}.ts`.

**Resultado.** `synced regular_low to v187` / `v1324` / `critical_unblock_low` (antes ausente);
os patches de arquivamento passam a avançar a versão da coleção.

Upstream: evolution-foundation/evolution-api#2576, PR #2685 (aberto em 18/12/2026).

## 2. Instância "open" que para de receber (stream errored out, ack class="status")

**Sintoma.** A cada ~50 min: `stream errored out` com `reasonNode: ack class="status"`; a
instância reconecta em 1–2 s, continua `open` e enviando, mas não recebe mais nada (mensagens,
votos em enquete, confirmações de entrega). Reiniciar a instância ou o container não resolve.

**Causa.** Desde set/2026 o WhatsApp manda stanzas `<status>` (atualizações de Status) que o
Baileys 7.0.0-rc.9 nunca confirma; na reconexão o mesmo `<status>` volta e trava a fila de
entrada (WhiskeySockets/Baileys#2858).

**Correção.** Backport do PR evolution-foundation/evolution-api#2788 (incluído na 2.3.8):
handler `CB:status` que confirma a stanza, também no processador offline. Aplicado no build por
`patches/patch-baileys-status.cjs`, que falha se a versão do Baileys ou os trechos mudarem.

**Resultado.** 737 stanzas `<status>` confirmadas e 521 mensagens presas liberadas em ~1 min,
sem QR novo.
