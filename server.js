import express from 'express'
import cors from 'cors'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const app = express()
const PORT = process.env.PORT || 3000

// Middleware
app.use(cors())
app.use(express.json())

// Статические файлы
app.use(express.static(join(__dirname, 'dist')))

// API endpoint для получения токена сессии
app.post('/api/session', async (req, res) => {
  try {
    const { model, apiKey } = req.body
    
    if (!apiKey) {
      return res.status(400).json({ 
        error: 'API ключ не предоставлен' 
      })
    }

    const response = await fetch('https://api.openai.com/v1/realtime/sessions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: model || 'gpt-4o-realtime-preview-2024-12-17',
        voice: 'alloy'
      }),
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error('OpenAI API error:', errorText)
      return res.status(response.status).json({ 
        error: 'Ошибка при создании сессии OpenAI',
        details: errorText
      })
    }

    const sessionData = await response.json()
    res.json(sessionData)
    
  } catch (error) {
    console.error('Server error:', error)
    res.status(500).json({ 
      error: 'Внутренняя ошибка сервера',
      details: error.message
    })
  }
})

// Fallback для SPA
app.get('*', (req, res) => {
  res.sendFile(join(__dirname, 'dist', 'index.html'))
})

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Сервер запущен на порту ${PORT}`)
  console.log(`Откройте http://localhost:${PORT} в браузере`)
})

