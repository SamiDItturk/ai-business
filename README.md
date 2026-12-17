# AI & Automation Business — Phase 1 workspace

## Folders
| Folder | What's in it |
|---|---|
| `demo-booking/` | Demo #1: AI booking assistant for a (fictional) dental clinic |
| `discovery/` | Interview script + tracker for talking to 15–20 businesses |
| `n8n-setup/` | Scripts to set up a separate n8n instance just for this business |
| `n8n-data/` | That n8n instance's data (created automatically, don't edit) |

This n8n runs on **port 5690** with its own data folder, fully separate from any other n8n you use.

## Run the demo
```powershell
.\start-demo.ps1
```
Wait ~1 minute until n8n prints "Editor is now accessible", then open:
- **Chat with the bot:** http://localhost:5690/webhook/5f0c9a52-7d1e-4b8a-9c3f-2e6d1a7b8c90/chat
- **Clinic owner dashboard (live bookings):** http://127.0.0.1:3001/
- **n8n editor (see/edit the workflow):** http://localhost:5690/ (first visit asks you to create a local owner account)

Demo trick: open the chat on one side and the dashboard on the other. Book an appointment and the
booking appears on the dashboard within 3 seconds.

## Customize for a prospect (5 minutes)
Edit `demo-booking/business.json` (name, services, prices, hours, FAQs) and restart the booking API.
The bot reads it on every message, so showing "*your* clinic's bot" to a prospect is easy.
Change the chat title in `demo-booking/workflow.json` (`title`, `initialMessages`), then run
`n8n-setup\redeploy.ps1` with n8n stopped.

## How demo #1 works
```
Chat page → n8n Chat Trigger → Get Business Info (booking API)
          → AI Agent (model + memory + 3 tools: check_availability, book_appointment, request_human)
          → Safety Check (blocks any "booking confirmed" reply when no booking was actually made)
          → reply
```
The booking API (`booking-api.js`) stands in for a client's real booking system.

## Known limitation: the AI model
The local model (`qwen3:4b-instruct` via Ollama, on a 4 GB laptop GPU) handles prices, FAQs and simple
bookings, but sometimes asks unnecessary questions or fails to finish a booking. The Safety Check stops it
from *lying* about bookings, but for demos to real prospects use a stronger model:
- **Cloud API model** (Claude / OpenAI / Gemini): most reliable; costs a few halalas per conversation.
- **Bigger local model** on a proper GPU server: for the "private / on-premise" version.

## Test the bot from the command line
```bash
bash demo-booking/test-chat.sh
```
