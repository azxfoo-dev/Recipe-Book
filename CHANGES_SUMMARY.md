# Summary of Changes for Shared API Keys

## Overview
This update transforms your Recipe Book from a **client-side-only app** (where each user needs their own API key) to a **backend-powered app** (where you provide shared API keys for all users).

---

## 📁 New Files Created

### 1. `/api/generate-recipe.js`
- **Purpose**: Backend endpoint that handles AI recipe generation
- **Features**:
  - Supports **Mistral** and **Gemini** providers
  - **Automatic fallback**: If Mistral fails, it tries Gemini
  - **Rate limiting**: 10 requests per minute per IP address
  - **Environment variables**: Uses `MISTRAL_API_KEY` and `GEMINI_API_KEY` from Vercel

### 2. `/api/config.js`
- **Purpose**: Configuration for AI providers (can be extended for future providers)
- **Includes**: Provider endpoints, headers, and response parsing logic

### 3. `/vercel.json`
- **Purpose**: Vercel configuration to route API requests correctly
- **Routes**:
  - `/api/*` → Serverless functions
  - All other routes → Static files

### 4. `/package.json`
- **Purpose**: Node.js project configuration for Vercel
- **Specifies**: Node.js version (>=18.0.0)

### 5. `/API_KEYS_INSTRUCTIONS.md`
- **Purpose**: Step-by-step guide for setting up API keys in Vercel
- **Includes**: Troubleshooting tips and fallback behavior explanation

---

## 📝 Modified Files

### 1. `/ai.js`
**Changes**:
- Removed: Direct API calls to Mistral, Gemini, and Claude
- Removed: API key storage in `localStorage`
- Added: `callBackend()` function to proxy requests through `/api/generate-recipe`
- Updated: Provider list to only include Mistral and Gemini (Claude removed)
- Updated: Error handling for backend responses

**Key Functions**:
- `callBackend(prompt, system)`: Calls the backend API
- `generateRecipe(system, userContent)`: Uses backend instead of direct AI calls
- All existing functions (`makeYourOwnRecipe`, `completeRecipe`, `extractRecipeFromPage`) now use the backend

### 2. `/app.js`
**Changes**:
- Removed: `refreshKeyStatus()` function (replaced with `refreshProviderStatus()`)
- Removed: API key input handling (`#f-apikey`, `#btn-clear-key`)
- Removed: Settings form submission for API keys
- Added: `refreshProviderStatus()` to show current provider selection
- Added: Event listener for `#btn-save-provider`
- Updated: Boot sequence to call `refreshProviderStatus()` instead of `refreshKeyStatus()`

### 3. `/index.html`
**Changes**:
- Removed: API key input field (`#f-apikey`)
- Removed: "Remove key" button (`#btn-clear-key`)
- Removed: Key status display (now shows provider status)
- Removed: Key help text (link to get API keys)
- Updated: Settings description to explain shared API keys
- Updated: Provider dropdown to only show Mistral and Gemini
- Added: "Save preference" button for provider selection

---

## 🔧 How It Works

### Request Flow
```
User Action (e.g., "Invent my recipe")
    ↓
Frontend (ai.js) calls /api/generate-recipe
    ↓
Backend (generate-recipe.js) receives request
    ↓
Rate limit check (10 requests/minute/IP)
    ↓
Try Mistral (if selected or default)
    ↓
If Mistral fails → Fallback to Gemini
    ↓
Return recipe to frontend
    ↓
Display recipe to user
```

### Fallback Logic
```javascript
// In generate-recipe.js
if (provider === 'mistral' && mistralKey) {
  result = await generateWithMistral(...);
  if (!result.success && geminiKey) {
    result = await generateWithGemini(...); // Fallback!
  }
}
```

### Rate Limiting
- **Limit**: 10 requests per minute per IP address
- **Storage**: In-memory (resets on cold start)
- **Response**: Returns `429 Too Many Requests` with `retryAfter` header

---

## 🎯 Where to Add API Keys

### **Vercel Dashboard → Your Project → Settings → Environment Variables**

Add these two variables:

| Name | Value | Description |
|------|-------|-------------|
| `MISTRAL_API_KEY` | Your Mistral API key | Primary provider |
| `GEMINI_API_KEY` | Your Google Gemini API key | Fallback provider |

**Important**: Do NOT check "Expose to Browser" - these must remain server-side only.

---

## 🚀 Deployment Steps

1. **Push changes to GitHub**:
   ```bash
   git add .
   git commit -m "Add backend API with shared keys and fallback"
   git push origin main
   ```

2. **Add environment variables in Vercel** (see above)

3. **Redeploy**:
   - Vercel will automatically deploy when you push to GitHub
   - Or manually click "Redeploy" in the Vercel dashboard

4. **Test**:
   - Open your deployed app
   - Try AI Kitchen, Import from URL, or "Write it for me" features
   - Verify recipes are generated successfully

---

## 🔄 Backward Compatibility

### What Changed for Users
- ✅ **No API key needed**: Users no longer need to provide their own keys
- ✅ **Same functionality**: All AI features work the same way
- ✅ **Provider selection**: Users can still choose between Mistral and Gemini
- ❌ **Removed**: API key input field in Settings

### What Changed for You (Admin)
- ✅ **Centralized keys**: You manage API keys in Vercel
- ✅ **Cost control**: You pay for all AI requests (monitor usage!)
- ✅ **Fallback**: Automatic failover from Mistral to Gemini
- ⚠️ **Responsibility**: You're now responsible for API costs and rate limits

---

## 💡 Recommendations

1. **Start with free tiers**: Both Mistral and Gemini have generous free tiers
2. **Monitor usage**: Check your AI provider dashboards regularly
3. **Set up alerts**: Configure billing alerts in your AI provider accounts
4. **Consider rate limits**: If you expect heavy traffic, consider:
   - Upgrading to paid plans
   - Adding more API keys and rotating them
   - Implementing user authentication to limit abuse

---

## 🐛 Known Limitations

1. **Rate limiting is in-memory**: Restarts when the serverless function cold-starts
   - For production, consider using Vercel Edge Config or a database

2. **No user authentication**: Anyone can use your API keys
   - For public apps, consider adding authentication or API key rotation

3. **Claude support removed**: Only Mistral and Gemini are supported in the backend
   - Can be added back if needed

---

## 📞 Need Help?

If you encounter issues:
1. Check the **Vercel deployment logs** for errors
2. Verify your **API keys are correct** in Vercel Environment Variables
3. Test your keys **directly with the provider's API**
4. Review the **browser console (F12)** for frontend errors
5. Check the **API_KEYS_INSTRUCTIONS.md** file for detailed setup instructions
