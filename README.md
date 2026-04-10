# Lea Record Shop

E-commerce de discos com suporte a alto volume de acessos em lançamentos exclusivos.

---

## Índice

- [Arquitetura](#arquitetura)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Rodando localmente](#rodando-localmente)
- [Endpoints](#endpoints)
- [Cenário de pico — Lançamento Hohpe](#cenário-de-pico--lançamento-hohpe)
- [Rumo à produção (AWS)](#rumo-à-produção-aws)
- [Decisões técnicas](#decisões-técnicas)

---

## Arquitetura

```
                        ┌─────────────────────────────────────┐
                        │         API Gateway (AWS API GW)     │
                        │  Rate limiting · Auth · Routing      │
                        └────────────┬────────────────────────┘
                                     │
              ┌──────────────────────┼──────────────────────┐
              ▼                      ▼                       ▼
   ┌──────────────────┐  ┌──────────────────┐  ┌──────────────────────┐
   │  Catálogo :3001  │  │ Clientes  :3002  │  │   Pedidos   :3003    │
   │  CRUD discos     │  │ Cadastro         │  │   Criar · Listar     │
   │  Filtros         │  │ Inativação       │  │   Filtrar            │
   └────────┬─────────┘  └────────┬─────────┘  └──────────┬───────────┘
            │                     │                        │
            │         ┌───────────┘                        │ DECR atômico
            │         │                         ┌──────────▼───────────┐
            ▼         ▼                         │   Redis (ElastiCache) │
   ┌──────────────────────────────┐             │  stock:disk:{id}      │
   │       PostgreSQL (RDS)       │             │  cache listas         │
   │  discos · clientes · pedidos │             └──────────┬────────────┘
   └──────────────────────────────┘                        │ enfileira
                                              ┌────────────▼────────────┐
                                              │     Fila (SQS / BullMQ)  │
                                              │  desacopla pico de escrita│
                                              └────────────┬─────────────┘
                                                           │ consome
                                              ┌────────────▼─────────────┐
                                              │   Worker (Lambda / ECS)   │
                                              │  persiste pedido · notifica│
                                              └──────────────────────────┘
```

### Fluxo de pedido — caminho feliz

```
POST /orders
  │
  ├─ 1. Valida cliente ativo (PostgreSQL)
  ├─ 2. Valida disco existe (PostgreSQL)
  ├─ 3. DECR atômico via Lua script no Redis
  │       ├─ resultado >= 0 → estoque reservado ✓
  │       └─ resultado  < 0 → 409 Out of Stock ✗
  ├─ 4. Enfileira job (BullMQ / SQS)
  └─ 5. Retorna 202 Accepted imediatamente
         (o cliente não espera o banco)

Worker (assíncrono)
  ├─ Cria Order no PostgreSQL com status CONFIRMED
  ├─ Decrementa disk.quantity no PostgreSQL
  └─ Em caso de falha: INCRBY Redis para compensar o estoque
```

---

## Estrutura do repositório

```
.
├── packages/
│   └── database/                   # Pacote compartilhado
│       ├── prisma/
│       │   ├── schema.prisma       # Modelos: Disk, Customer, Order
│       │   └── seed.ts             # Seed: disco Hohpe + dados demo
│       └── src/index.ts            # Re-exporta PrismaClient
│
├── services/
│   ├── catalog/                    # Porta 3001
│   │   └── src/
│   │       ├── controllers/        # Validação de input (Zod)
│   │       ├── services/           # Lógica de negócio + cache Redis
│   │       ├── routes/
│   │       └── __tests__/          # disks.service · disks.controller
│   │
│   ├── customers/                  # Porta 3002
│   │   └── src/
│   │       ├── controllers/
│   │       ├── services/
│   │       ├── routes/
│   │       └── __tests__/          # customers.service · customers.controller
│   │
│   └── orders/                     # Porta 3003
│       └── src/
│           ├── lib/
│           │   ├── redis.ts        # atomicDecrement (Lua) + compensateStock
│           │   └── queue.ts        # Definição da fila BullMQ
│           ├── controllers/
│           ├── services/           # Orquestra guarda, DECR, enqueue
│           ├── workers/            # Processa jobs: persiste no PostgreSQL
│           ├── routes/
│           └── __tests__/          # orders.service · orders.controller · redis.lib · orders.worker
│
├── docker-compose.yml
├── package.json                    # npm workspaces
└── tsconfig.base.json
```

---

## Rodando localmente

### Pré-requisitos

- [Node.js](https://nodejs.org) >= 20
- [Docker](https://www.docker.com) e Docker Compose

### 1. Instalar dependências

```bash
npm install
```

### 2. Configurar variáveis de ambiente

```bash
cp .env.example .env
```

O arquivo padrão já aponta para os containers do Compose (`localhost:5432`, `localhost:6379`). Nenhuma alteração é necessária para rodar localmente.

### 3. Subir a infraestrutura

```bash
docker compose up postgres redis -d
```

### 4. Banco de dados

**Primeiro uso** — cria os arquivos de migration e aplica no banco:

```bash
npm run db:migrate:dev
```

O Prisma vai solicitar um nome para a migration (ex: `init`). Os arquivos gerados em `packages/database/prisma/migrations/` devem ser versionados no git.

**Usos subsequentes** (e em produção) — aplica migrations já existentes:

```bash
npm run db:migrate
```

**Popular com dados de demo** (incluindo o disco da Hohpe com 500 unidades):

```bash
npm run db:seed
```

### 5. Iniciar os serviços

```bash
npm run dev
```

O comando já compila o pacote `database` (incluindo geração do Prisma Client) antes de subir os serviços. Se alterar o `schema.prisma` durante o desenvolvimento, rode `npm run build -w @lea-record-shop/database` e reinicie o `dev`.

Ou subir tudo via Docker (serviços + infra):

```bash
docker compose up --build
```

### 6. Verificar saúde dos serviços

```bash
curl http://localhost:3001/health   # catalog
curl http://localhost:3002/health   # customers
curl http://localhost:3003/health   # orders
```

---

## Endpoints

### Catálogo — `http://localhost:3001`

| Método | Rota | Descrição |
|--------|------|-----------|
| `GET` | `/disks` | Lista discos (filtros: `style`, `releaseYear`, `artist`, `name`) |
| `POST` | `/disks` | Cria disco |
| `GET` | `/disks/:id` | Busca disco por ID |
| `PUT` | `/disks/:id` | Atualiza disco |
| `DELETE` | `/disks/:id` | Remove disco |

**Exemplo — listar com filtros:**
```bash
curl "http://localhost:3001/disks?style=Indie&artist=Hohpe"
```

**Exemplo — criar disco:**
```bash
curl -X POST http://localhost:3001/disks \
  -H "Content-Type: application/json" \
  -d '{"name":"We are Reactive","artist":"Hohpe","releaseYear":2025,"style":"Indie","quantity":500}'
```

---

### Clientes — `http://localhost:3002`

| Método | Rota | Descrição |
|--------|------|-----------|
| `POST` | `/customers` | Cadastra cliente |
| `GET` | `/customers/:id` | Busca cliente |
| `PUT` | `/customers/:id` | Atualiza cadastro |
| `PATCH` | `/customers/:id/deactivate` | Inativa cliente |

**Exemplo — cadastrar:**
```bash
curl -X POST http://localhost:3002/customers \
  -H "Content-Type: application/json" \
  -d '{
    "document": "123.456.789-00",
    "fullName": "Ada Lovelace",
    "birthDate": "1815-12-10",
    "email": "ada@example.com",
    "phone": "+55 11 91234-5678"
  }'
```

---

### Pedidos — `http://localhost:3003`

| Método | Rota | Descrição |
|--------|------|-----------|
| `POST` | `/orders` | Cria pedido (com controle atômico de estoque) |
| `GET` | `/orders` | Lista pedidos (filtros: `customerId`, `from`, `to`) |
| `GET` | `/orders/:id` | Busca pedido |

**Exemplo — criar pedido:**
```bash
curl -X POST http://localhost:3003/orders \
  -H "Content-Type: application/json" \
  -d '{
    "customerId": "<uuid>",
    "diskId": "hohpe-we-are-reactive",
    "quantity": 1
  }'
```

**Exemplo — listar por período:**
```bash
curl "http://localhost:3003/orders?customerId=<uuid>&from=2025-01-01T00:00:00Z&to=2025-12-31T23:59:59Z"
```

---

## Rodando os testes

```bash
# Todos os serviços
npm test

# Serviço específico
npm test -w @lea-record-shop/catalog
npm test -w @lea-record-shop/customers
npm test -w @lea-record-shop/orders
```

### Cobertura

```bash
# Todos os serviços
npm run test:coverage

# Serviço específico
npm run test:coverage -w @lea-record-shop/orders
```

O relatório é exibido no terminal e salvo em `services/*/coverage/` (formato lcov, compatível com SonarQube e Codecov).

### O que cada serviço testa

**catalog** — 25 testes
- `DisksService`: cache miss/hit, `create` (inicializa Redis, rejeita duplicata), `update` (sincroniza estoque), `remove`
- `DisksController`: todos os endpoints HTTP — 200, 201, 204, 400, 404, 409, 500

**customers** — 22 testes
- `CustomersService`: `create`/`update` rejeita duplicata de documento ou e-mail; `update`/`deactivate` retornam `null` se não encontrado
- `CustomersController`: todos os endpoints HTTP — 200, 201, 400, 404, 409, 500

**orders** — 28 testes
- `OrdersService`: happy path, guards (cliente inativo/inexistente, disco inexistente, Redis ausente), oversell simulation (3.000 requisições concorrentes → exatamente 500 bem-sucedidas)
- `OrdersController`: todos os HTTP codes — 202, 400, 403, 404, 409, 422, 500
- `redis.ts`: `atomicDecrement` retorna estoque restante, -1 (insuficiente), -2 (chave ausente); `compensateStock` chama `INCRBY`
- `orders.worker.ts`: persiste pedido e decrementa `disk.quantity`; chama `compensateStock` em falha; ignora job `undefined`

Nenhuma dependência externa é necessária: Redis, Prisma e BullMQ são mockados.

---

## Cenário de pico — Lançamento Hohpe

**Contexto:** 3.000 usuários/minuto (50 req/s) tentando comprar um disco com tiragem de 500 unidades.

### Por que não basta decrementar no PostgreSQL?

Uma query `UPDATE disks SET quantity = quantity - 1 WHERE id = ? AND quantity > 0` no PostgreSQL sob 50 req/s gera contenção de lock na mesma linha, aumenta latência e ainda permite race conditions sem isolamento adequado.

### A solução: Lua script no Redis

```
POST /orders
  │
  └─ EVAL luaScript stock:disk:{id} qty
        ├─ Executa atomicamente (single-threaded no Redis)
        ├─ Lê, verifica e decrementa em uma única operação
        └─ Impossível haver oversell — não existe janela de race condition
```

O script Lua em [`services/orders/src/lib/redis.ts`](services/orders/src/lib/redis.ts):

```lua
local val = redis.call('GET', KEYS[1])
if val == false then return -2 end       -- chave não encontrada
local current = tonumber(val)
local requested = tonumber(ARGV[1])
if current < requested then return -1 end  -- estoque insuficiente
redis.call('DECRBY', KEYS[1], requested)
return current - requested               -- retorna estoque restante
```

### O que os 2.500 usuários sem estoque recebem

```json
HTTP 409 Conflict
{ "error": "OUT_OF_STOCK" }
```

A resposta chega em milissegundos — o Redis rejeita antes de tocar no banco. Sem timeout, sem fila de espera, sem lentidão perceptível.

---

## Rumo à produção (AWS)

A arquitetura local já reflete o design de produção. As trocas são pontuais:

### 1. Fila: BullMQ → SQS

BullMQ foi usado localmente por rodar no mesmo Redis do Compose, sem dependência extra. Em produção, a troca é cirúrgica:

```typescript
// Local (BullMQ)
await orderQueue.add('place-order', payload);

// Produção (SQS)
await sqsClient.send(new SendMessageCommand({
  QueueUrl: process.env.SQS_QUEUE_URL,
  MessageBody: JSON.stringify(payload),
}));
```

A lógica do worker (`processOrder` em [`orders.worker.ts`](services/orders/src/workers/orders.worker.ts)) não muda — só o transporte. Em produção ela vira o handler de uma **Lambda com trigger SQS**.

### 2. Worker: processo interno → Lambda

| Local | Produção |
|-------|----------|
| `startOrderWorker()` no mesmo processo do servidor | Lambda com event source mapping no SQS |
| Escala junto com o serviço | Escala independentemente (até 1.000 execuções paralelas) |

### 3. Banco: local → RDS Multi-AZ

```
DATABASE_URL=postgresql://user:pass@rds-endpoint:5432/lea_record_shop
```

Trocar a variável de ambiente. Migrations rodam via `npm run db:migrate` no pipeline de CI/CD ou como task do ECS antes do deploy.

### 4. Redis: local → ElastiCache

```
REDIS_URL=redis://elasticache-endpoint:6379
```

Para o lançamento Hohpe, considerar **ElastiCache com cluster mode** para garantir disponibilidade do contador de estoque.

### 5. Containers: Docker local → ECS Fargate

Cada serviço já tem seu [`Dockerfile`](services/catalog/Dockerfile) com build multi-stage. O pipeline de CI publica as imagens no ECR e o ECS atualiza as tasks automaticamente.

O auto scaling do ECS pode ser configurado com target tracking no número de requisições por target (ALB `RequestCountPerTarget`).

### 6. API Gateway

Configurar rate limiting por IP ou por `customerId` para o endpoint `POST /orders` no dia do lançamento — impede que bots esgotem o estoque antes dos clientes reais.

### Resumo das variáveis de ambiente em produção

| Variável | Valor |
|----------|-------|
| `DATABASE_URL` | Endpoint do RDS |
| `REDIS_URL` | Endpoint do ElastiCache |
| `SQS_QUEUE_URL` | ARN/URL da fila SQS |
| `NODE_ENV` | `production` |
| `PORT` | Definido pela task definition do ECS |

---

## Decisões técnicas

| Decisão | Motivo |
|---------|--------|
| **Node.js + TypeScript** | Stack declarada no desafio; tipagem estática reduz bugs em código de infraestrutura crítica |
| **Express** | Sem overhead de framework; direto ao ponto para APIs REST |
| **Prisma ORM** | Migrations versionadas, type-safety nas queries, suporte first-class a PostgreSQL |
| **Redis (ElastiCache)** | Operações atômicas via Lua script para controle de estoque; cache de leitura para o catálogo |
| **BullMQ** | Substituto local para SQS: mesma semântica producer/consumer, roda no Redis já presente |
| **Zod** | Validação e parsing de input na borda (controller) — erros claros, sem surpresas de tipo no service |
| **npm workspaces** | Monorepo simples sem ferramentas extras; schema Prisma compartilhado entre serviços |
| **Docker Compose** | Ambiente de desenvolvimento idêntico para todos; zero configuração manual |
