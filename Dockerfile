FROM mcr.microsoft.com/playwright:v1.58.2-noble
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm install --omit=dev
COPY src ./src
RUN mkdir -p renders && chown -R pwuser:pwuser /app
USER pwuser
ENV NODE_ENV=production
EXPOSE 3000
CMD ["npm","start"]
