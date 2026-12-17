#!/usr/bin/env bash
# Runs 3 test conversations against the demo bot and prints the booking system's view.
# Usage: bash test-chat.sh     (n8n on 5690 and booking-api on 3001 must be running)
W=http://localhost:5690/webhook/5f0c9a52-7d1e-4b8a-9c3f-2e6d1a7b8c90/chat
RUN=$RANDOM
TMP=$(mktemp)
say(){
  echo ">> [$1] $2"
  node -e 'process.stdout.write(JSON.stringify({action:"sendMessage",sessionId:process.argv[1],chatInput:process.argv[2]}))' "$1-$RUN" "$2" > "$TMP"
  local t0=$(date +%s)
  curl -s -X POST $W -H 'Content-Type: application/json; charset=utf-8' --data-binary @"$TMP" --max-time 300 \
    | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log("<< "+JSON.parse(s).output)}catch{console.log("<< RAW "+s.slice(0,300))}})'
  echo "   ($(( $(date +%s) - t0 ))s)"; echo
}
curl -s -X POST http://127.0.0.1:3001/api/reset > /dev/null
say ar "السلام عليكم، كم سعر تبييض الأسنان؟ وابغى موعد يوم الاثنين الساعة ٦ ونص المغرب"
say ar "تمام. اسمي سارة محمد وجوالي 0569876543"
say en "Hi, I want a cleaning tomorrow at 10am. I'm Omar Saleh, 0541231234"
say en2 "Do you have parking? And can I bring my 3 year old son for a checkup?"
echo "=== booking system data"
curl -s http://127.0.0.1:3001/api/bookings | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);j.bookings.forEach(b=>console.log("BOOKED",b.id,b.name,b.service,b.date,b.time));j.handovers.forEach(h=>console.log("HANDOVER",h.id,h.name,h.reason));if(!j.bookings.length)console.log("no bookings")})'
rm -f "$TMP"
