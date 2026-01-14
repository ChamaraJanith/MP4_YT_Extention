document.addEventListener('DOMContentLoaded', () => {
    const urlDisplay = document.getElementById('urlDisplay');
    const convertBtn = document.getElementById('convertBtn');
    const statusArea = document.getElementById('statusArea');
    const statusText = document.getElementById('statusText');
    const loader = document.getElementById('loader');

    // -------------------------------------------------------------
    // 🔴 IMPORTANT: Replace with YOUR RapidAPI Key
    // You can get one for free at: https://rapidapi.com/hub
    // Search for "YouTube MP3" or "Youtube to MP3 Helper"
    // -------------------------------------------------------------
    const RAPIDAPI_KEY = '98929ce48amshf8dcfa6f3a6f4ddp1371cbjsn82d52bb7f014'; 
    const RAPIDAPI_HOST = 'youtube-media-downloader.p.rapidapi.com';
    // -------------------------------------------------------------

    let currentVideoId = null;

    // 1. Get current tab URL
    chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
        const currentTab = tabs[0];
        const url = currentTab.url;
        
        if (url.includes("youtube.com") || url.includes("youtu.be")) {
            urlDisplay.textContent = url;
            
            // Extract Video ID
            try {
                const urlObj = new URL(url);
                if (urlObj.hostname === 'youtu.be') {
                    currentVideoId = urlObj.pathname.slice(1);
                } else {
                    currentVideoId = urlObj.searchParams.get('v');
                }
            } catch(e) { console.error(e); }

            if (currentVideoId) {
                convertBtn.disabled = false;
                convertBtn.onclick = fetchDownloadLink;
            } else {
                showStatus("Could not find Video ID", true);
            }
        } else {
            urlDisplay.textContent = "Please open a YouTube video first.";
            convertBtn.disabled = true;
            convertBtn.style.backgroundColor = "#999";
        }
    });

    // 2. Fetch Link from RapidAPI
    async function fetchDownloadLink() {
        if (!currentVideoId) return;
        
        // UI Updates
        convertBtn.disabled = true;
        showStatus("Connecting to Server...", false, true); 

        const options = {
            method: 'GET',
            headers: {
                'X-RapidAPI-Key': RAPIDAPI_KEY,
                'X-RapidAPI-Host': RAPIDAPI_HOST
            }
        };

        // Timeout Promise (30s)
        const timeout = new Promise((_, reject) => 
            setTimeout(() => reject(new Error("Request Timed Out (30s)")), 30000)
        );

        try {
            console.log(`Fetching details for: ${currentVideoId}`);
            
            // Endpoint: /v2/video/details
            const fetchPromise = fetch(`https://${RAPIDAPI_HOST}/v2/video/details?videoId=${currentVideoId}`, options);
            const response = await Promise.race([fetchPromise, timeout]);

            if (!response.ok) {
                const text = await response.text();
                throw new Error(`API Error: ${response.status} ${text.substring(0, 50)}`);
            }

            const data = await response.json();
            console.log("API Response:", data);
            
            // Recursive helper to find VALID audio url
            function findAudioUrl(obj) {
                if (!obj) return null;
                
                // Direct match logic
                if (obj.url && typeof obj.url === 'string') {
                    const u = obj.url;
                    // Filter out images (ggpht, jpg, png, etc)
                    if (u.includes('ggpht.com') || u.match(/\.(jpg|jpeg|png|webp)/i)) return null;
                    
                    // If explicit mimetype say audio, trust it
                    if (obj.mimeType && obj.mimeType.includes("audio")) return u;
                    
                    // If structure strongly suggests audio (common in this API)
                    if (obj.quality && obj.sizeText) return u; // usually valid media object
                }

                let found = null;
                // Search keys
                for (let key in obj) {
                    if (typeof obj[key] === 'object') {
                        found = findAudioUrl(obj[key]);
                        if (found) return found;
                    }
                }
                return null;
            }

            // 1. First try strictly for 'audios' array which is most reliable
            let downloadUrl = null;
            if (data.audios && data.audios[0]) downloadUrl = data.audios[0].url;
            else if (data.items && data.items[0] && data.items[0].audios) downloadUrl = data.items[0].audios[0].url;
            else if (data.videos && data.videos.items && data.videos.items[0] && data.videos.items[0].audios) downloadUrl = data.videos.items[0].audios[0].url;

            // 2. If strict path failed, use the smart recursive search but safer now
            if (!downloadUrl) {
                 downloadUrl = findAudioUrl(data);
            }

            if (downloadUrl) {
                 // Check if downloads permission is active
                 if (chrome.downloads) {
                     showStatus("Download Started! ⬇️", false);
                     chrome.downloads.download({
                         url: downloadUrl,
                         saveAs: true
                     }, (id) => {
                         if (chrome.runtime.lastError) {
                             console.error("DL Error:", chrome.runtime.lastError);
                             chrome.tabs.create({ url: downloadUrl }); // Fallback
                         }
                     });
                 } else {
                     // Fallback for when user hasn't reloaded extension yet
                     console.warn("chrome.downloads is undefined. User needs to reload extension.");
                     showStatus("⚠️ Please RELOAD extension to fix direct downloads!", true);
                     setTimeout(() => {
                         chrome.tabs.create({ url: downloadUrl });
                     }, 1500);
                 }
            } else {
                 console.error("Structure:", JSON.stringify(data));
                 const debugSnippet = JSON.stringify(data).substring(0, 150);
                 showStatus(`No MP4 link found. (Got: ${debugSnippet})`, true);
            }

        } catch (error) {
            console.error("Fetch Error:", error);
            showStatus(error.message || "Connection Failed", true);
            
            // Show Fallback Button
            if (!document.getElementById('fallbackBtn')) {
                const fallbackBtn = document.createElement('button');
                fallbackBtn.id = 'fallbackBtn';
                fallbackBtn.innerText = "Try Web Downloader (Backup)";
                fallbackBtn.style = "width:100%; margin-top:10px; padding:8px; background:#333; color:white; border:none; border-radius:4px; cursor:pointer;";
                fallbackBtn.onclick = () => {
                    window.open(`https://tomp3.cc/en/search?q=https://www.youtube.com/watch?v=${currentVideoId}`, '_blank');
                };
                document.querySelector('.card').appendChild(fallbackBtn);
            }
        } finally {
            convertBtn.disabled = false;
        }
    }

    function showStatus(msg, isError = false, isLoading = false) {
        statusArea.style.display = 'block';
        statusText.textContent = msg;
        statusText.className = isError ? 'error-msg' : 'success-msg';
        loader.style.display = isLoading ? 'block' : 'none';
    }
});
