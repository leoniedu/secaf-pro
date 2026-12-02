# Chrome Web Store — guia de submissão

Tudo que você precisa para publicar o SECAF-PRO na Chrome Web Store, com os textos prontos para copiar e colar no [Developer Dashboard](https://chrome.google.com/webstore/devconsole).

## Pré-requisitos

1. **Conta de desenvolvedor** — taxa única de US$ 5 em <https://chrome.google.com/webstore/devconsole>.
2. **Screenshots** — 1280×800 ou 640×400 px (PNG ou JPEG), até 5. Envie nesta ordem (todas 1280×800, já sem os dados pessoais do cabeçalho do SECAF):
   1. [`docs/screenshot.png`](screenshot.png) — resultado sobre a apuração do mês;
   2. [`docs/screenshot-editar.png`](screenshot-editar.png) — parâmetros abertos para edição;
   3. [`docs/screenshot-detalhes.png`](screenshot-detalhes.png) — resultado com os detalhes abertos.

   Ao mudar o visual do painel, substitua-as por novas capturas, cortadas em 16:10 sem lotação, SIAPE e demais dados pessoais.

## Empacotamento (ZIP)

O hook `githooks/pre-push` gera `dist/secaf-pro.zip` a cada push, já com a versão incrementada. Envie esse arquivo em **Developer Dashboard → Items → New Item** (ou **Package → Upload new package**, para atualizar).

Para gerar manualmente, a partir da raiz do repositório (apenas os arquivos da extensão — nada de `.git`, `githooks/`, `docs/` etc.):

```sh
zip -r dist/secaf-pro.zip manifest.json background.js secaf_helper.js error.html images -x "*.DS_Store"
```

## Aba "Store listing"

| Campo | Valor |
|-------|-------|
| Nome | SECAF-PRO |
| Idioma | Português (Brasil) |
| Categoria | Productivity → Workflow & Planning (ou Tools) |

**Descrição curta** (máx. 132 caracteres):

> Calcula horas presenciais no sistema SECAF do IBGE, conforme as regras do PGD 2.0.

**Descrição detalhada:**

> Extensão não oficial que calcula o saldo de horas presenciais no sistema SECAF do IBGE, com base nas regras do PGD 2.0.
>
> Como usar:
> 1. Acesse o sistema SECAF e abra a apuração do mês desejado.
> 2. Clique no ícone da extensão.
> 3. O resultado aparece na hora: quanto falta cumprir no mês, a média necessária por dia útil restante, quanto falta trabalhar hoje e se você está à frente ou atrás do ritmo esperado.
> 4. Se precisar, ajuste os valores detectados (horas obrigatórias, férias e feriados) e clique em Calcular.
>
> Recursos:
> • Resultado imediato ao clicar no ícone, com destaque para quanto falta cumprir e a média necessária por dia útil restante
> • Meta do dia: mostra quanto ainda falta trabalhar hoje, já descontando as horas de hoje
> • Indicador de ritmo: mostra se você está à frente ou atrás das horas esperadas até ontem
> • Detecção automática dos feriados e pontos facultativos listados no SECAF, inclusive os de meio período (ex.: ponto facultativo após as 13h), que descontam 4h em vez de 8h e contam como meio dia na média diária
> • Detecção automática dos dias de férias já registrados na apuração do mês (permite ajuste manual para férias futuras ainda não lançadas no SECAF)
> • Cruzamento automático entre a lista de feriados e os dias de férias, para não descontar duas vezes um feriado que cai durante as férias
> • Opção de incluir ou não o dia de hoje no cálculo
> • Todo o processamento é local — nenhum dado sai do seu navegador
>
> Esta extensão é um projeto independente, desenvolvido por servidor, e não é um produto oficial do IBGE.

## Aba "Privacy practices"

**Single purpose (finalidade única):**

> Calcular o saldo de horas presenciais do usuário a partir dos dados exibidos na página do sistema SECAF que ele está visualizando, quando ele clica no ícone da extensão.

**Justificativas de permissão:**

| Permissão | Justificativa |
|-----------|---------------|
| `activeTab` | A extensão só é executada na aba ativa e apenas quando o usuário clica no ícone. Não roda em segundo plano nem em outras abas. |
| `scripting` | Necessária para injetar o script de cálculo na página do SECAF após o clique do usuário. |

(Não há host permissions: o acesso é concedido apenas à aba ativa, no momento do clique.)

**Uso de dados:** marque que a extensão **não coleta nem usa dados de usuário**. Não há certificação de venda/transferência a declarar além disso.

**Privacy policy URL:**

> https://github.com/leoniedu/secaf-pro/blob/main/PRIVACY.md

## Aba "Distribution"

- **Visibilidade:** como o público é restrito a servidores do IBGE, considere **Unlisted** — a extensão só é encontrada por quem tem o link, mas a instalação é normal. Use **Public** apenas se quiser que apareça em buscas.
- **Regiões:** apenas Brasil é suficiente.

## Recomendações antes de enviar

1. **Bump de versão:** o hook de pre-push já cuida disso e gera o ZIP; confira apenas que a versão no `dist/secaf-pro.zip` enviado corresponde à do `manifest.json`.
2. **Revisão:** a primeira análise costuma levar de 1 a 3 dias úteis. Rejeições mais comuns: ícone placeholder, descrição vaga da finalidade única e permissões não justificadas — os textos acima cobrem esses pontos.
