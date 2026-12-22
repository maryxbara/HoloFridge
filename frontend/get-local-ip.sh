#!/bin/bash
# Helper script to get your local IP address for Expo Go setup

echo "🔍 Finding your local IP address..."
echo ""

# Try different methods to get local IP
if [[ "$OSTYPE" == "darwin"* ]]; then
    # macOS
    IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || ifconfig | grep "inet " | grep -v 127.0.0.1 | awk '{print $2}' | head -1)
elif [[ "$OSTYPE" == "linux-gnu"* ]]; then
    # Linux
    IP=$(hostname -I | awk '{print $1}' 2>/dev/null || ip route get 1 | awk '{print $7; exit}')
else
    echo "❌ Unsupported OS. Please find your local IP manually."
    exit 1
fi

if [ -z "$IP" ]; then
    echo "❌ Could not automatically detect IP address."
    echo ""
    echo "Please find it manually:"
    echo "  macOS: ifconfig | grep 'inet ' | grep -v 127.0.0.1"
    echo "  Linux: hostname -I"
    exit 1
fi

echo "✅ Your local IP address is: $IP"
echo ""
echo "📝 Add this to your frontend/.env file:"
echo "   EXPO_PUBLIC_API_URL=http://$IP:3000"
echo ""
echo "Then restart Expo with: npm start"

