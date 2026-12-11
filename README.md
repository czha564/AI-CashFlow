# AI Cashflow

> Intelligent Contract Management & Cash Flow Prediction for SMBs.

**AI Cashflow** is a comprehensive financial tool designed for Small and Medium-sized Businesses (SMBs). It leverages the power of Generative AI (Gemini 1.5) to automate contract analysis, visualize cash flow trends, and provide actionable business insights.

![Project Status](https://img.shields.io/badge/Status-Work_in_Progress-yellow)
![Tech Stack](https://img.shields.io/badge/AI-Gemini_1.5_Flash-blue)

## 🖼️ Poster
<img width="2245" height="3179" alt="AICashflow Poster" src="https://github.com/user-attachments/assets/5a112b7d-55c3-48d5-a103-39ef7d0d954a" />

##  📺 Demo
https://github.com/user-attachments/assets/10a29cb9-a330-4c08-ba7c-bc79a13d6ef2

## 📖 Table of Contents

- [Background](#-background)
- [Key Features](#-key-features)
- [Tech Stack](#-tech-stack)
- [Getting Started](#-getting-started)
- [Roadmap](#-roadmap)

## 💡 Background

For SMB owners and financial staff, managing cash flow and tracking customer compliance is often manual and error-prone. **AI Cashflow** solves this by transforming static contract documents into dynamic financial data. It helps decision-makers visualize their financial health and understand customer behavior through AI-driven analysis.



## ✨ Key Features

- **📄 AI-Powered Contract Extraction**
  - Upload PDF/Image contracts.
  - Automatically extract key terms, payment schedules, and compliance clauses.
- **💸 Smart Cash Flow Management**
  - Edit down payment information and adjust schedules.
  - Visualize data with Weekly, Monthly, Quarterly, and Yearly charts.
- **🤖 AI Chatbot Analyst**
  - Deep-dive analysis via a conversational interface.
  - Ask questions like *"How will a delay in Client A's payment affect next month's cash flow?"*
- **👥 Customer Behavior Insights**
  - Analyze historical data to identify payment trends and risks.
- **📊 Predictive Analytics**
  - Forecast future cash flow based on contract terms and historical performance.

## 📘 User Manual (Leasing Broker / Property Manager Scenario)

- User manual (leasing broker scenario, full feature coverage): [User Manual](docs/leasing-broker-user-manual-zh.md)

## 🚀 Deployment

- **AWS (EC2 + Docker Compose)**:
  - Provision an EC2 instance and install Docker + Docker Compose.
  - Configure environment variables (e.g., Supabase + Gemini API key), then run the Docker Compose stack.
  - Networking: put CloudFront (HTTPS) + ALB (HTTP:80) in front, and lock down EC2 to only allow inbound HTTP (80) from the ALB security group.
- **Demo URL**: [`https://d2t3nv7s9i4klw.cloudfront.net/`](https://d2t3nv7s9i4klw.cloudfront.net/)

## 🛠 Tech Stack

**Frontend**
- React
- TypeScript
- Tailwind CSS

**Backend**
- Node.js (Express.js)
- JavaScript

**AI & Database**
- **AI Model:** Google Gemini 1.5 Flash
- **Database:** Supabase (PostgreSQL)

## 🚀 Getting Started

Follow these steps to set up the project locally.

### Prerequisites

Ensure you have the following installed:
- [Node.js](https://nodejs.org/) (v16 or higher recommended)
- npm (comes with Node.js)
- A [Supabase](https://supabase.com/) account and project.
- A [Google AI Studio](https://aistudio.google.com/) API Key (for Gemini).

### Installation

1. **Clone the repository**
    ```bash
    git clone https://github.com/CS778-LY-2025-Consulting-Challenge/AICashFlow
    cd AICashFlow
    ```

2. **Install Frontend Dependencies**
    ```bash
    cd client
    npm install
    ```

3. **Install Backend Dependencies**
    ```bash
    cd ../server
    npm install
    ```

4. **Environment Setup**
   - Create `.env` file in the `frontend` and `backend` directory respectively and add the keys

     ```

### Running the Project

To run the project in development mode:

**Start the Backend Server:**
```bash
# In the /server directory
npm run dev
```

**Start the Frontend Development Server:**
```bash
# In the /client directory
npm start
```

The application will be accessible at `http://localhost:3000`.

## 📅 Roadmap

- **Phase 1: Core Features**
  - Implement contract uploading and data extraction.
  - Enable cash flow chart visualization.
  - Add AI Chatbot Analyst for cash flow analysis.

- **Phase 2: Enhanced Predictive Analytics**
  - Develop advanced forecasting models.
  - Integrate customer behavior analytics.

- **Phase 3: SaaS Deployment**
  - Deploy the platform as a SaaS solution.
  - Optimize for multi-tenancy.

---
We hope **AI Cashflow** becomes your go-to tool for intelligent financial management!
