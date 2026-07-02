# Hackthletes Frontend

React + Vite frontend for the Hackthletes AI Assignment Helper. It provides the chat interface, file upload flow, and download experience for generated assignment outputs.

## Setup

Install dependencies:

```bash
npm install
```

Create or update `.env`:

```env
VITE_API_URL=http://127.0.0.1:8000
```

Start the development server:

```bash
npm run dev
```

Open http://localhost:5173 in your browser.

## Scripts

```bash
npm run dev      # Start local development server
npm run build    # Type-check and build for production
npm run lint     # Run ESLint
npm run preview  # Preview the production build locally
```

## Notes

- Make sure the backend is running on the URL configured in `VITE_API_URL`.
- The default backend URL is `http://localhost:8000` if `VITE_API_URL` is not set.
