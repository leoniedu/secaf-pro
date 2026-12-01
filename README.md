# SECAF-PRO - Extensão para Chrome

Esta extensão para Chrome permite calcular horas presenciais no sistema SECAF do IBGE, com base nas regras do PGD 2.0.

![Painel de resultado do SECAF-PRO sobre a apuração do mês no SECAF](docs/screenshot.png)

## Instalação

Para instalar a extensão, siga estes passos:

1. Abra o Chrome e navegue para `chrome://extensions/`
2. Ative o "Modo do desenvolvedor" no canto superior direito
3. Clique em "Carregar sem compactação"
4. Selecione a pasta `secaf-pro` que contém os arquivos da extensão
5. A extensão será instalada e aparecerá na barra de ferramentas do Chrome

## Uso

1. Acesse o sistema SECAF do IBGE e abra a apuração do mês desejado
2. Clique no ícone da extensão na barra de ferramentas
3. O resultado aparece na hora, calculado com os valores detectados na página: quanto falta cumprir no mês, a média necessária por dia útil restante, quanto falta trabalhar hoje e se você está à frente ou atrás do ritmo esperado
4. Para ajustar, clique na linha de parâmetros acima do resultado: horas obrigatórias (padrão: 64), dias de férias (por exemplo, férias ainda não registradas no SECAF) e feriados/pontos facultativos. Cada dia de meio período é marcado com "p" (ex.: 24p,31p) e desconta 4h em vez de 8h. No mês atual, desmarque "Incluir as horas de hoje" se você não está trabalhando mas o relógio do SECAF está contando. Clique em Calcular para recalcular

## Recursos

- Cálculo automático de horas presenciais baseado nas regras do PGD 2.0 do IBGE
- Resultado imediato ao clicar no ícone, com destaque para quanto falta cumprir e a média necessária por dia útil restante
- Meta do dia: a média diária vale também para hoje e não muda ao longo do dia; a linha "Hoje" mostra quanto ainda falta, já descontando o que você trabalhou hoje
- Indicador de ritmo: compara as horas trabalhadas até ontem com as esperadas, distribuindo as horas devidas igualmente pelos dias úteis do mês
- Detecção automática dos feriados e pontos facultativos listados no SECAF (fins de semana são ignorados)
- Detecção automática de pontos facultativos de meio período (ex.: "após as 13h", "até as 14 horas"), que descontam 4h em vez de 8h e contam como meio dia na média diária e no ritmo
- Detecção automática dos dias de férias já registrados na apuração do mês (com ajuste manual para férias futuras ainda não lançadas no SECAF)
- Cruzamento automático entre a lista de feriados e os dias de férias, para não descontar duas vezes um feriado que cai durante as férias
- Opção de incluir ou não o dia de hoje no cálculo
- Horas no formato usual brasileiro: 39h50, 48h, 45min
- Todo o processamento é local — nenhum dado sai do seu navegador
- Compatível com o sistema SECAF do IBGE

## Detalhes Técnicos

Esta extensão foi desenvolvida usando JavaScript puro e APIs do Chrome. Ela funciona extraindo dados da página do SECAF e realizando cálculos com base nas regras do PGD 2.0.

### Arquivos Principais

- `manifest.json`: Configuração da extensão
- `background.js`: Script de fundo que gerencia a execução da extensão
- `secaf_helper.js`: Script principal que contém a lógica de cálculo
- `error.html`: Página de erro exibida quando a extensão é usada fora do sistema SECAF

## Desenvolvimento

Para contribuir com o desenvolvimento desta extensão:

1. Clone este repositório e ative os hooks do projeto: `git config core.hooksPath githooks`
2. Faça suas alterações
3. Rode os testes do motor de cálculo com `bun test` (simulam meses com feriados, férias, horas trabalhadas e entradas do formulário e comparam o resultado com um modelo independente das regras) e teste a extensão localmente seguindo as instruções de instalação
4. Envie um pull request com suas melhorias

A cada push, o hook `githooks/pre-push` incrementa a versão em `manifest.json` e gera novamente `dist/secaf-pro.zip`, o pacote enviado à Chrome Web Store.

## Licença

Este projeto está licenciado sob a licença MIT - veja o arquivo LICENSE para detalhes.

## Observações

Esta é uma extensão não oficial e funciona apenas no sistema SECAF do IBGE.
