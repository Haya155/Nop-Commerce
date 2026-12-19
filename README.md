# Day & Leaf 🌿

### Korean Skincare E-Commerce with AI Shopping Assistant

Day & Leaf is a bilingual e-commerce platform specializing in Korean skincare products, designed to provide customers in Jordan with a personalized, convenient, and intelligent online shopping experience.

The project is built using nopCommerce 5.00.2 and enhanced with a customized storefront and an AI-powered shopping assistant.

---

## Project Objectives

- Provide a modern and user-friendly online skincare store.
- Help customers discover products suitable for their skin type, concerns, and budget.
- Simplify the shopping experience through artificial intelligence.
- Support both Arabic and English languages.
- Provide an integrated e-commerce management system.

---

## Product Categories

The store includes 64 products across five categories:

| Category | Number of Products |
|---|---:|
| Cleansers | 15 |
| Serums & Treatments | 15 |
| Moisturizers | 15 |
| Sunscreens | 15 |
| Gift Boxes | 4 |
| **Total** | **64** |

---

## Key Features

- Customized storefront and brand identity.
- Responsive design for desktop, tablet, and mobile devices.
- Arabic and English language support with RTL layout.
- Product search, filtering, and categorization.
- Product size variations and inventory management.
- Customer registration and account management.
- Shopping cart and wishlist.
- Checkout and order management.
- Delivery across Jordan.
- Cash on Delivery and PayPal Sandbox integration.
- Percentage-based and fixed-amount discount coupons.
- Customized informational and customer support pages.
- AI-powered shopping assistant.

---

## AI Shopping Assistant

A custom AI plugin was developed and integrated into nopCommerce to provide intelligent customer support and personalized shopping assistance.

The assistant uses the Qwen 3 model through Ollama and integrates with the store's catalog and business services to provide relevant information.

### AI Capabilities

- Search products by name, brand, category, size, and price.
- Recommend products based on customer preferences.
- Generate personalized skincare routines.
- Provide budget-based product recommendations.
- Answer questions about product prices and availability.
- Provide shipping, payment, and discount information.
- Assist customers with shopping cart operations.
- Provide authenticated customers with order information.
- Support Arabic and English conversations.
- Support voice interaction.
- Maintain conversational context.
- Restrict responses to store-related topics.

### AI Architecture

```text
Customer
    │
    ▼
AI Chat Interface
    │
    ▼
ASP.NET Core AI Plugin
    │
    ▼
Ollama / Qwen 3
    │
    ▼
Tool Calling
    │
    ▼
nopCommerce Services
    │
    ▼
SQL Server Database
```

The AI assistant uses tool calling to connect customer requests with store functionality and retrieve relevant store data.

---

## Business Model

Day & Leaf follows a Business-to-Consumer (B2C) e-commerce model.

The platform focuses on selling Korean skincare products and curated gift boxes directly to customers, with personalized recommendations and AI-powered shopping assistance as its main value proposition.

### Value Proposition

- Curated Korean skincare products.
- Personalized skincare recommendations.
- Intelligent bilingual customer support.
- Convenient online shopping.
- Multiple product sizes and gift boxes.
- Delivery across Jordan.

### Revenue Model

- Individual skincare product sales.
- Gift box sales.
- Product bundles.
- Repeat customer purchases.

---

## Technologies Used

| Technology | Purpose |
|---|---|
| nopCommerce 5.00.2 | E-commerce platform |
| ASP.NET Core / .NET 10 | Backend development |
| C# | Business logic and plugin development |
| SQL Server | Database management |
| Razor Views | Storefront development |
| HTML5 & CSS3 | User interface and styling |
| JavaScript | Client-side functionality |
| Terrace Theme | Storefront customization |
| Ollama | Local AI model execution |
| Qwen 3 8B | AI language model |
| PayPal Sandbox | Online payment testing |
| Git & GitHub | Version control |

---

## Project Structure

```text
nopCommerce_5.00.2_Source/
└── src/
    ├── Libraries/
    ├── Plugins/
    │   └── Nop.Plugin.Widgets.SkincareAI/
    ├── Presentation/
    │   └── Nop.Web/
    │       └── Themes/
    │           └── Terrace/
    └── Tests/
```

### Main Components

- **Libraries:** Core business logic, data access, and application services.
- **Plugins:** Extensions and custom integrations.
- **SkincareAI:** Custom AI plugin for product recommendations and customer support.
- **Presentation:** Web application, controllers, views, and user interface.
- **Terrace:** Customized storefront theme for Day & Leaf.
- **Tests:** Automated testing projects.

### AI Plugin Structure

```text
Nop.Plugin.Widgets.SkincareAI/
├── Controllers/
├── Services/
│   ├── ChatAgentService.cs
│   └── OllamaService.cs
├── Views/
│   └── PublicInfo.cshtml
├── Content/
│   ├── robot.png
│   ├── skincare-ai.css
│   └── skincare-ai.js
└── plugin.json
```

### AI Plugin Components

- **Controllers:** Handle customer chat requests.
- **ChatAgentService:** Processes requests and executes store-related operations.
- **OllamaService:** Communicates with the local AI language model.
- **PublicInfo.cshtml:** Renders the AI assistant interface.
- **JavaScript:** Handles chat interactions and voice functionality.
- **CSS:** Provides the assistant's visual styling.
- **plugin.json:** Defines plugin metadata and configuration.

---

## Getting Started

### Prerequisites

- .NET 10 SDK
- Visual Studio with .NET 10 support
- Microsoft SQL Server
- SQL Server Management Studio (SSMS)
- Ollama
- Qwen 3 8B model

### 1. Clone the Repository

```bash
git clone https://github.com/Haya155/Nop-Commerce.git
```

Navigate to the project directory:

```bash
cd Nop-Commerce
```

### 2. Database Configuration

- Restore the SQL Server database backup provided separately.
- Configure the database connection locally.
- Ensure SQL Server is running.
- Do not commit database credentials to GitHub.

### 3. Install the AI Model

Install Ollama from:

https://ollama.com/

Download the Qwen 3 model:

```bash
ollama pull qwen3:8b
```

Verify the installed model:

```bash
ollama list
```

Start the Ollama service if it is not already running:

```bash
ollama serve
```

The default local Ollama API endpoint is:

```text
http://localhost:11434
```

### 4. Build and Run the Application

- Open the nopCommerce solution in Visual Studio.
- Restore NuGet packages.
- Build the solution.
- Set `Nop.Web` as the startup project.
- Run the application.

Alternatively, from the repository root:

```bash
cd src/Presentation/Nop.Web
dotnet restore
dotnet build
dotnet run
```

### 5. Enable the AI Plugin

From the nopCommerce administration panel:

```text
Administration
    → Configuration
    → Local Plugins
    → SkincareAI
```

Ensure that the plugin is installed and enabled.

---

## Administration Features

The administration panel allows store administrators to manage:

- Products and categories.
- Product attributes and specifications.
- Inventory and stock availability.
- Customers and customer accounts.
- Orders and payments.
- Shipping methods.
- Discounts and coupon codes.
- Languages and localization.
- Store content and informational pages.
- Themes and plugins.

---

## Security and Privacy

- Customer authentication and authorization.
- Store-related AI responses.
- Customer-specific order access.
- Confirmation before AI-assisted cart additions.
- Local AI model execution.
- Sensitive configuration files and database credentials should be excluded from version control.

---

## Project Status

This project was developed as a practical software engineering training project.

PayPal integration operates in Sandbox mode for testing purposes.

Production deployment requires additional configuration, security review, and testing.

---

## Developer

**Haya Ahmad**

Software Engineering Graduate

GitHub: [Haya155](https://github.com/Haya155)

---

## Acknowledgments

- [nopCommerce](https://www.nopcommerce.com/) — Open-source e-commerce platform.
- [Cartenvo](https://www.cartenvo.com/) — Terrace theme.
- [Ollama](https://ollama.com/) — Local AI model execution.
- [Qwen](https://qwenlm.github.io/) — AI language model.

The original nopCommerce and third-party theme licenses and copyright notices remain applicable.

---

**Day & Leaf — Made for Your Glow. 🌿**
