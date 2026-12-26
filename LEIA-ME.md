# Rota Express

## Publicar de graça (GitHub Pages) — pelo notebook
1. Extraia o arquivo `rota-express.zip` (botão direito > Extrair tudo).
2. Crie uma conta em https://github.com (plano Free).
3. Clique em **New repository**, nome `rota-express`, marque **Public** e crie.
4. Na página do repositório, clique em **uploading an existing file**.
5. Arraste todos os arquivos **de dentro** da pasta extraída (não a pasta) e clique em **Commit changes**.
6. Abra **Settings > Pages**. Em *Branch*, escolha `main` e `/ (root)`, depois **Save**.
7. Após alguns minutos o endereço aparece ali: `https://SEU-USUARIO.github.io/rota-express/`

O código fica público. Seus endereços não: eles ficam somente no seu celular.

## Usar no Android
1. Abra o endereço no Chrome, com internet.
2. Menu ⋮ > **Adicionar à tela inicial** (ou **Instalar app**).
3. Faça uma leitura de teste ainda com internet, para baixar o leitor de etiquetas.
4. Permita a localização quando o app pedir.

## Limitações
- **Etiqueta:** o leitor ainda não foi testado com uma etiqueta real da J&T. Confira sempre os campos.
- **Imagem:** gira e melhora o contraste; não corrige perspectiva. Fotografe de frente.
- **Código de barras:** usa o detector do próprio Chrome, quando o aparelho tem.
- **Endereços:** o OpenStreetMap nem sempre tem o número da casa. Nesses casos aparece "localização aproximada" e o ponto pode ser marcado no mapa.
- **Rota:** é uma boa ordem calculada por aproximação, não há garantia de ser a melhor possível. Não considera trânsito. Os tempos são de carro.
- **Muitas paradas:** acima de 200 pontos, ou se o serviço de ruas falhar, usa linha reta e avisa.
- **Sem internet:** ver, editar, cadastrar e dar baixa funcionam. Ler etiquetas deve funcionar depois que o leitor foi baixado (ainda não testado no celular). Mapa, localização de endereços e otimização precisam de internet.
- **Google Maps:** os links de várias paradas vão em blocos de 4.

## O que sai do celular
| Serviço | Recebe |
|---|---|
| ViaCEP | o CEP |
| Nominatim (OpenStreetMap) | o endereço (sem nome nem código) |
| OSRM | coordenadas |
| Mapa OpenStreetMap | a região visualizada |
| Google Maps / Waze | o destino, quando você toca em navegar |

Os serviços gratuitos do OpenStreetMap e do OSRM são para uso leve, sem garantia. Antes de vender o app por assinatura, será preciso trocar por um serviço que permita uso comercial.
