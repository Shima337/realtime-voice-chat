import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card.jsx'
import { Mic, MicOff, Play, Square, Key } from 'lucide-react'
import './App.css'

function App() {
  const [isConnected, setIsConnected] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [systemPrompt, setSystemPrompt] = useState('Ты дружелюбный помощник, который отвечает кратко и по делу.')
  const [apiKey, setApiKey] = useState('')
  const [messages, setMessages] = useState([])
  const [connectionStatus, setConnectionStatus] = useState('Отключен')
  
  const peerConnectionRef = useRef(null)
  const dataChannelRef = useRef(null)
  const audioElementRef = useRef(null)
  const mediaStreamRef = useRef(null)

  // Инициализация WebRTC соединения
  const initializeConnection = async () => {
    try {
      if (!apiKey.trim()) {
        setConnectionStatus('Ошибка: не указан API ключ')
        return
      }

      setConnectionStatus('Подключение...')
      
      // Получаем токен для подключения к OpenAI Realtime API
      const tokenResponse = await fetch('/api/session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4o-realtime-preview-2024-12-17',
          apiKey: apiKey
        })
      })
      
      if (!tokenResponse.ok) {
        throw new Error('Не удалось получить токен сессии')
      }
      
      const { client_secret } = await tokenResponse.json()
      
      // Создаем WebRTC соединение
      const pc = new RTCPeerConnection()
      peerConnectionRef.current = pc
      
      // Настраиваем аудио элемент для воспроизведения
      const audioEl = audioElementRef.current
      audioEl.autoplay = true
      pc.ontrack = (e) => {
        audioEl.srcObject = e.streams[0]
      }
      
      // Получаем доступ к микрофону
      const ms = await navigator.mediaDevices.getUserMedia({
        audio: true
      })
      mediaStreamRef.current = ms
      pc.addTrack(ms.getTracks()[0])
      
      // Настраиваем канал данных для отправки событий
      const dc = pc.createDataChannel('oai-events')
      dataChannelRef.current = dc
      
      dc.addEventListener('open', () => {
        setConnectionStatus('Подключен')
        setIsConnected(true)
        
        // Отправляем начальную конфигурацию сессии
        const sessionUpdate = {
          type: 'session.update',
          session: {
            instructions: systemPrompt,
            voice: 'alloy',
            input_audio_format: 'pcm16',
            output_audio_format: 'pcm16',
            turn_detection: {
              type: 'server_vad',
              threshold: 0.5,
              prefix_padding_ms: 300,
              silence_duration_ms: 200
            }
          }
        }
        dc.send(JSON.stringify(sessionUpdate))
      })
      
      dc.addEventListener('message', (e) => {
        const event = JSON.parse(e.data)
        handleRealtimeEvent(event)
      })
      
      // Создаем offer и устанавливаем соединение
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      
      const sdpResponse = await fetch(`https://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview-2024-12-17`, {
        method: 'POST',
        body: offer.sdp,
        headers: {
          Authorization: `Bearer ${client_secret.value}`,
          'Content-Type': 'application/sdp'
        }
      })
      
      const answer = {
        type: 'answer',
        sdp: await sdpResponse.text()
      }
      await pc.setRemoteDescription(answer)
      
    } catch (error) {
      console.error('Ошибка подключения:', error)
      setConnectionStatus('Ошибка подключения')
      setIsConnected(false)
    }
  }

  // Обработка событий от Realtime API
  const handleRealtimeEvent = (event) => {
    console.log('Получено событие:', event)
    
    switch (event.type) {
      case 'conversation.item.created':
        if (event.item.type === 'message') {
          setMessages(prev => [...prev, {
            id: event.item.id,
            role: event.item.role,
            content: event.item.content || [],
            timestamp: new Date()
          }])
        }
        break
      case 'response.text.delta':
        setMessages(prev => {
          const newMessages = [...prev]
          const lastMessage = newMessages[newMessages.length - 1]
          if (lastMessage && lastMessage.role === 'assistant') {
            const lastContent = lastMessage.content[lastMessage.content.length - 1]
            if (lastContent && lastContent.type === 'text') {
              lastContent.text += event.delta
            } else {
              lastMessage.content.push({
                type: 'text',
                text: event.delta
              })
            }
          }
          return newMessages
        })
        break
      case 'input_audio_buffer.speech_started':
        setIsRecording(true)
        break
      case 'input_audio_buffer.speech_stopped':
        setIsRecording(false)
        break
    }
  }

  // Отключение от сессии
  const disconnect = () => {
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close()
      peerConnectionRef.current = null
    }
    if (dataChannelRef.current) {
      dataChannelRef.current.close()
      dataChannelRef.current = null
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop())
      mediaStreamRef.current = null
    }
    setIsConnected(false)
    setIsRecording(false)
    setConnectionStatus('Отключен')
    setMessages([])
  }

  // Очистка при размонтировании компонента
  useEffect(() => {
    return () => {
      disconnect()
    }
  }, [])

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-4">
      <div className="max-w-4xl mx-auto space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-center text-2xl font-bold text-gray-800">
              Голосовой чат с ИИ
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Поле для API ключа */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                <Key className="w-4 h-4" />
                OpenAI API ключ:
              </label>
              <Input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="sk-proj-..."
                className="font-mono text-sm"
                disabled={isConnected}
              />
              <p className="text-xs text-gray-500">
                Ваш API ключ будет использован только для этой сессии и не сохраняется
              </p>
            </div>

            {/* Поле для системного промпта */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700">
                Характер ИИ (системный промпт):
              </label>
              <Textarea
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                placeholder="Опишите, как должен вести себя ИИ..."
                className="min-h-[100px]"
                disabled={isConnected}
              />
            </div>

            {/* Статус подключения */}
            <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
              <span className="text-sm font-medium">Статус:</span>
              <span className={`text-sm font-semibold ${
                isConnected ? 'text-green-600' : 
                connectionStatus === 'Подключение...' ? 'text-yellow-600' : 
                'text-red-600'
              }`}>
                {connectionStatus}
              </span>
            </div>

            {/* Кнопки управления */}
            <div className="flex gap-4 justify-center">
              {!isConnected ? (
                <Button 
                  onClick={initializeConnection}
                  className="flex items-center gap-2"
                  disabled={connectionStatus === 'Подключение...' || !apiKey.trim()}
                >
                  <Play className="w-4 h-4" />
                  Начать разговор
                </Button>
              ) : (
                <Button 
                  onClick={disconnect}
                  variant="destructive"
                  className="flex items-center gap-2"
                >
                  <Square className="w-4 h-4" />
                  Закончить разговор
                </Button>
              )}
            </div>

            {/* Индикатор записи */}
            {isConnected && (
              <div className="flex items-center justify-center p-4">
                <div className={`flex items-center gap-2 ${isRecording ? 'text-red-600' : 'text-gray-400'}`}>
                  {isRecording ? <Mic className="w-6 h-6" /> : <MicOff className="w-6 h-6" />}
                  <span className="text-sm font-medium">
                    {isRecording ? 'Слушаю...' : 'Говорите в микрофон'}
                  </span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* История сообщений */}
        {messages.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">История разговора</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {messages.map((message) => (
                  <div
                    key={message.id}
                    className={`p-3 rounded-lg ${
                      message.role === 'user' 
                        ? 'bg-blue-100 ml-8' 
                        : 'bg-gray-100 mr-8'
                    }`}
                  >
                    <div className="text-xs text-gray-500 mb-1">
                      {message.role === 'user' ? 'Вы' : 'ИИ'} • {message.timestamp.toLocaleTimeString()}
                    </div>
                    <div className="text-sm">
                      {message.content.map((content, idx) => (
                        content.type === 'text' ? content.text : ''
                      )).join('')}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Скрытый аудио элемент для воспроизведения */}
        <audio ref={audioElementRef} style={{ display: 'none' }} />
      </div>
    </div>
  )
}

export default App

