# API Keys Setup Instructions

## Where to Add Your API Keys

Since this app now uses **shared API keys** (instead of requiring each user to provide their own), you need to add your keys to **Vercel's Environment Variables**. Here's how:

---

## 🔑 Step 1: Get Your API Keys

### **Mistral API Key** (Primary)
1. Go to [Mistral Console](https://console.mistral.ai/)
2. Sign in or create an account
3. Navigate to **API Keys** in your account settings
4. Create a new API key and copy it

### **Google Gemini API Key** (Fallback)
1. Go to [Google AI Studio](https://aistudio.google.com/apikey)
2. Sign in with your Google account
3. Click **Create API Key**
4. Copy the generated key

---

## ⚙️ Step 2: Add Keys to Vercel

1. **Go to your Vercel project**:
   - Open [Vercel Dashboard](https://vercel.com/dashboard)
   - Select your **Recipe Book** project

2. **Navigate to Settings**:
   - Click on **Settings** tab in the top navigation
   - Select **Environment Variables** from the left sidebar

3. **Add Environment Variables**:
   - Click **Add New** button
   - Add the following variables:
     
   | Name | Value | Required |
   |------|-------|----------|
   | `MISTRAL_API_KEY` | Your Mistral API key | ✅ Yes |
   | `GEMINI_API_KEY` | Your Google Gemini API key | ✅ Yes (for fallback) |

4. **Save**:
   - Click **Save** for each variable
   - **Do NOT check "Expose to Browser"** - these should remain server-side only

---

## 🔄 Step 3: Redeploy

1. After adding the environment variables, **redeploy your project**:
   - Go to the **Deployments** tab
   - Click **Redeploy** on your latest deployment
   - Or push a small change to your repo to trigger a new deployment

2. **Wait for deployment to complete** (usually < 1 minute)

---

## ✅ Step 4: Test It

1. Open your deployed app (e.g., `https://recipe-book.vercel.app`)
2. Go to **Settings** tab
3. Select **Mistral** or **Gemini** as your provider
4. Try using the **AI Kitchen** or **Import from URL** features
5. The app should now work without asking users for their own API keys

---

## 🔄 Fallback Behavior

The app is configured with **automatic fallback**:
- If you select **Mistral** and it fails (rate limited, invalid key, etc.), it will automatically try **Gemini**
- If **Gemini** is selected and fails, it will show an error (no fallback to Mistral in this case)
- If both keys are missing, users will see an error message

---

## 💡 Tips

1. **Monitor Usage**:
   - Check your [Mistral Console](https://console.mistral.ai/) and [Google Cloud Console](https://console.cloud.google.com/) for usage and billing
   - Free tiers have limits (e.g., Mistral: ~32k tokens/day, Gemini: ~15 requests/minute)

2. **Rate Limits**:
   - The app includes **basic rate limiting** (10 requests per minute per IP)
   - If you hit provider limits, consider upgrading your plan or adding more keys

3. **Security**:
   - Never commit API keys to GitHub
   - Vercel environment variables are encrypted and not exposed to the public
   - Rotate your keys if you suspect they've been compromised

4. **Multiple Keys**:
   - You can add multiple keys for the same provider (e.g., `MISTRAL_API_KEY_2`) and modify the backend to rotate them

---

## 🚨 Troubleshooting

### "No API keys configured"
- **Fix**: Make sure you've added both `MISTRAL_API_KEY` and `GEMINI_API_KEY` in Vercel Environment Variables

### "Too many requests"
- **Fix**: You've hit the rate limit. Wait a minute and try again, or upgrade your AI provider plan

### "AI features not working"
- **Fix**: Check the browser console (F12 → Console) for errors
- Verify your API keys are correct in Vercel
- Test your keys directly with the provider's API

### "Fallback not working"
- **Fix**: Ensure both `MISTRAL_API_KEY` and `GEMINI_API_KEY` are set in Vercel
- Check that your Mistral key is valid (test it directly with Mistral's API)

---

## 📧 Need Help?

If you're having issues:
1. Double-check your API keys are correct
2. Verify the environment variables are added to **Vercel** (not GitHub)
3. Check the Vercel deployment logs for errors
4. Test with a simple API call to verify your keys work
