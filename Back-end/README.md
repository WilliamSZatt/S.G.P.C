# Backend do ComércioOS

API REST em TypeScript, Node.js e Express para as telas Home, Login, Cadastro e Recuperação de acesso.

As telas autenticadas de Clientes, Estoque e Vendas também possuem endpoints
persistentes e protegidos por JWT. A integração dos componentes React com essas
rotas pode ser feita posteriormente sem alterar o contrato do banco.

As listas do frontend começam vazias e são preenchidas somente com dados
retornados pela API.

## Executar localmente

```powershell
cd back-end
npm install
Copy-Item .env.example .env
npx prisma generate
npx prisma db push
npm run dev
```

O servidor inicia em `http://localhost:3333`. O banco utilizado é o MySQL
`comercioos`, em `127.0.0.1:3306`. Antes de executar os comandos, substitua
`SUA_SENHA` no arquivo `.env` pela senha local do usuário `root`.

O schema atual cobre comércio, usuários, clientes, produtos, estoque, vendas,
itens de venda, pagamentos e despesas. O módulo fiscal e a tabela
`centro_fiscal` não fazem parte desta versão.

## Endpoints

| Método | Rota | Uso |
| --- | --- | --- |
| GET | `/health` | Verifica se a API está disponível |
| GET | `/api/home` | Retorna os dados públicos da Home |
| POST | `/api/auth/register` | Cria comércio e usuário administrador |
| POST | `/api/auth/login` | Autentica e retorna JWT |
| GET | `/api/auth/me` | Retorna o usuário do JWT enviado no Bearer token |
| POST | `/api/auth/forgot-password` | Gera token de recuperação sem expor se o e-mail existe |
| POST | `/api/auth/reset-password` | Redefine a senha usando o token |
| DELETE | `/api/auth/account` | Exclui permanentemente o comércio e seus dados |
| GET | `/api/clients` | Lista clientes do comércio autenticado |
| POST | `/api/clients` | Cadastra cliente |
| GET | `/api/clients/:id` | Consulta cliente e compras recentes |
| PATCH | `/api/clients/:id` | Atualiza dados ou status do cliente |
| GET | `/api/inventory/products` | Lista produtos e filtros de estoque |
| POST | `/api/inventory/products` | Cadastra produto (admin) |
| PATCH | `/api/inventory/products/:id` | Atualiza produto (admin) |
| POST | `/api/inventory/products/:id/movements` | Registra entrada, baixa ou ajuste (admin) |
| GET | `/api/inventory/products/:id/movements` | Consulta histórico de estoque |
| GET | `/api/sales` | Lista vendas do comércio autenticado |
| GET | `/api/sales/:id` | Consulta venda detalhada |
| POST | `/api/sales` | Finaliza venda e baixa estoque |

O cadastro recebe os campos usados por `Register.tsx`: `cnpj`, `legalName`,
`fantasyName`, `ie`, `segment`, `cep`, `address`, `number`, `city`, `state`,
`name`, `phone`, `email`, `password`, `confirmPassword`, `terms` e `privacy`.

Para chamadas autenticadas, envie:

```http
Authorization: Bearer <jwt>
```

O JWT de autenticação é persistente e não possui expiração por tempo. A cada
requisição, o backend valida no Prisma se a conta, o usuário, o papel e o
comércio ainda existem e estão ativos. Para encerrar a conta, envie `DELETE
/api/auth/account` com o JWT e o body `{ "password": "senha-atual" }`. A
exclusão do comércio usa a relação em cascata e invalida o token imediatamente.

Em desenvolvimento, o token de recuperação é impresso no console. Em produção,
configure `PASSWORD_RESET_WEBHOOK_URL` para encaminhar o token a um serviço de
e-mail por meio do axios. Nunca use o `JWT_SECRET` padrão em produção. Como o token é persistente, use
HTTPS, proteja o armazenamento do navegador e considere implementar revogação
de sessões se houver múltiplos dispositivos.

## Clientes, estoque e vendas

Todas as rotas exigem `Authorization: Bearer <jwt>`. O `storeId` é obtido do
token e aplicado no servidor; não é aceito do cliente. Isso impede que uma
conta consulte ou altere dados de outro comércio.

Administradores podem criar/editar produtos e registrar movimentações. Usuários
autenticados podem consultar estoque, clientes e registrar vendas. A finalização
de venda valida cliente, produto, status e quantidade disponível dentro de uma
transação Prisma, grava os itens, reduz o estoque, atualiza o total gasto do
cliente e cria uma movimentação do tipo `SALE`.

Exemplo de venda:

```json
{
  "clientId": "cm...",
  "discount": 0,
  "paymentMethod": "pix",
  "items": [
    { "productId": "cm...", "quantity": 2 }
  ]
}
```

Os valores aceitos para `paymentMethod` são `dinheiro`, `pix`, `credito` e
`debito`.

## Validações e exclusão

O cadastro valida:

- CPF ou CNPJ com dígitos verificadores corretos;
- formato de e-mail;
- senha mínima e confirmação;
- data de nascimento entre 18 e 100 anos;
- campos obrigatórios do comércio e aceite dos termos.

O backend consegue validar se um e-mail tem formato válido, mas não consegue
provar que a caixa postal pertence à pessoa sem um fluxo de confirmação por
e-mail. Para essa etapa, configure o webhook de recuperação ou um provedor de
e-mail transacional.

Excluir a conta em `DELETE /api/auth/account` exclui o comércio por cascata,
incluindo usuários, clientes, produtos, movimentos, vendas, itens de venda,
pagamentos e despesas.
O logout apenas remove o token do navegador e não apaga dados.

Os identificadores são `cuid()` e não são sequenciais. Eles não devem ser
reutilizados ou transferidos para outro usuário após exclusão; isso evita
colisões e preserva a integridade das referências históricas.
