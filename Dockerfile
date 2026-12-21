FROM n8nio/n8n:latest

USER root
# exceljs is installed next to n8n so Code nodes can require() it.
RUN npm install -g exceljs
USER node

# Code nodes may require these (see also docker-compose.yml).
ENV NODE_FUNCTION_ALLOW_EXTERNAL=exceljs,variance-lib
ENV NODE_FUNCTION_ALLOW_BUILTIN=fs,path
