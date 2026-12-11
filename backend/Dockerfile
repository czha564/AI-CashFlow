FROM node:18-alpine

  WORKDIR /app

  # Copy package files
  COPY package*.json ./

# Install production dependencies
RUN npm ci --omit=dev

  # Copy application files
  COPY . .

# Backend listens on PORT (default 3001)
EXPOSE 3001

  # Start the application
  CMD ["npm", "start"]