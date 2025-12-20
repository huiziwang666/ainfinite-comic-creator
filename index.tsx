/* tslint:disable */
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import {GoogleGenAI, Type} from '@google/genai';

declare global {
  interface AIStudio {
    openSelectKey: () => Promise<void>;
  }
  interface Window {
    aistudio?: AIStudio;
  }
}

async function openApiKeyDialog() {
  if (window.aistudio?.openSelectKey) {
    await window.aistudio.openSelectKey();
  } else {
    // Fallback if not in the specific environment
    console.error("API Key selection not available");
  }
}

// --- Types ---
interface Scene {
  title: string;
  description: string;
  dialogue: string;
}

interface StoryData {
  characterSheet: string;
  settingDescription: string;
  storySummary: string;
  scenes: Scene[];
}

// --- State ---
let activeScenes: Scene[] = [];
let storyData: StoryData | null = null;
let referenceImageBase64: string | null = null;
let userTopic = "";
let userCharacters = "";
let userStyle = "";

// --- DOM Elements ---
const gridEl = document.getElementById('comic-grid') as HTMLDivElement;
const comicSection = document.getElementById('comic-section') as HTMLDivElement;
const welcomeScreen = document.getElementById('welcome-screen') as HTMLDivElement;
const chatInput = document.getElementById('chat-input') as HTMLTextAreaElement;
const userMessageEl = document.getElementById('user-message') as HTMLDivElement;
const userMessageText = document.getElementById('user-message-text') as HTMLParagraphElement;
const aiMessageText = document.getElementById('ai-message-text') as HTMLDivElement;
const fileInput = document.getElementById('ref-image-input') as HTMLInputElement;
const previewImgContainer = document.getElementById('ref-image-preview') as HTMLDivElement;
const previewImg = document.getElementById('preview-img') as HTMLImageElement;
const setupStatusEl = document.getElementById('setup-status') as HTMLDivElement;
const btnCreateStory = document.getElementById('btn-create-story') as HTMLButtonElement;

// --- Initialization ---
function init() {
  if (fileInput) {
    fileInput.addEventListener('change', handleFileSelect);
  }
}

function handleFileSelect(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    referenceImageBase64 = e.target?.result as string;
    previewImg.src = referenceImageBase64;
    previewImgContainer.classList.remove('hidden');
  };
  reader.readAsDataURL(file);
}

// --- Suggestion Handler ---
(window as any).useSuggestion = (suggestion: string) => {
  chatInput.value = suggestion;
  chatInput.focus();
};

// --- Edit Description Functions ---
(window as any).toggleEditDescription = (index: number) => {
  const viewEl = document.getElementById(`desc-view-${index}`);
  const editEl = document.getElementById(`desc-edit-${index}`);
  const textarea = document.getElementById(`desc-textarea-${index}`) as HTMLTextAreaElement;

  if (viewEl && editEl) {
    viewEl.classList.add('hidden');
    editEl.classList.remove('hidden');
    if (textarea) {
      textarea.value = activeScenes[index]?.description || '';
      textarea.focus();
    }
  }
};

(window as any).saveDescription = (index: number) => {
  const textarea = document.getElementById(`desc-textarea-${index}`) as HTMLTextAreaElement;
  const viewEl = document.getElementById(`desc-view-${index}`);
  const editEl = document.getElementById(`desc-edit-${index}`);

  if (textarea && activeScenes[index]) {
    activeScenes[index].description = textarea.value;
    if (viewEl) viewEl.innerHTML = textarea.value || 'No description provided.';
  }

  if (viewEl && editEl) {
    viewEl.classList.remove('hidden');
    editEl.classList.add('hidden');
  }
};

(window as any).cancelEditDescription = (index: number) => {
  const viewEl = document.getElementById(`desc-view-${index}`);
  const editEl = document.getElementById(`desc-edit-${index}`);

  if (viewEl && editEl) {
    viewEl.classList.remove('hidden');
    editEl.classList.add('hidden');
  }
};

// --- Edit Dialogue Functions ---
(window as any).toggleEditDialogue = (index: number) => {
  const viewEl = document.getElementById(`dialogue-view-${index}`);
  const editEl = document.getElementById(`dialogue-edit-${index}`);
  const textarea = document.getElementById(`dialogue-textarea-${index}`) as HTMLTextAreaElement;

  if (viewEl && editEl) {
    viewEl.classList.add('hidden');
    editEl.classList.remove('hidden');
    if (textarea) {
      textarea.value = activeScenes[index]?.dialogue || '';
      textarea.focus();
    }
  }
};

(window as any).saveDialogue = (index: number) => {
  const textarea = document.getElementById(`dialogue-textarea-${index}`) as HTMLTextAreaElement;
  const viewEl = document.getElementById(`dialogue-view-${index}`);
  const editEl = document.getElementById(`dialogue-edit-${index}`);

  if (textarea && activeScenes[index]) {
    activeScenes[index].dialogue = textarea.value;
    if (viewEl) viewEl.innerHTML = textarea.value || 'No dialogue.';
  }

  if (viewEl && editEl) {
    viewEl.classList.remove('hidden');
    editEl.classList.add('hidden');
  }
};

(window as any).cancelEditDialogue = (index: number) => {
  const viewEl = document.getElementById(`dialogue-view-${index}`);
  const editEl = document.getElementById(`dialogue-edit-${index}`);

  if (viewEl && editEl) {
    viewEl.classList.remove('hidden');
    editEl.classList.add('hidden');
  }
};

// --- Download Panel (Kindle-ready size) ---
(window as any).downloadPanel = async (index: number) => {
  const imgEl = document.getElementById(`img-${index}`) as HTMLImageElement;
  const scene = activeScenes[index];

  if (!imgEl || !imgEl.src) {
    alert('Please generate the panel first.');
    return;
  }

  // 4K resolution at 3:4 aspect ratio
  const KINDLE_WIDTH = 3000;
  const KINDLE_HEIGHT = 4000;

  const canvas = document.createElement('canvas');
  canvas.width = KINDLE_WIDTH;
  canvas.height = KINDLE_HEIGHT;
  const ctx = canvas.getContext('2d');

  if (!ctx) return;

  // Draw the image
  const img = new Image();
  img.crossOrigin = 'anonymous';

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = reject;
    img.src = imgEl.src;
  });

  // Draw image to fill canvas (dialogue is already in the AI-generated image)
  ctx.drawImage(img, 0, 0, KINDLE_WIDTH, KINDLE_HEIGHT);

  // Download
  const link = document.createElement('a');
  link.download = `panel-${String(index + 1).padStart(2, '0')}-${scene.title?.replace(/[^a-zA-Z0-9]/g, '-') || 'comic'}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
};

// --- Step 1: Generate Script ---
(window as any).createStoryboard = async () => {
  const apiKey = process.env.API_KEY;
  if (!apiKey) {
    setupStatusEl.textContent = 'Please add your API Key first.';
    setupStatusEl.classList.remove('hidden');
    await openApiKeyDialog();
    return;
  }

  // Get Inputs from chat and sidebar
  const styleInput = document.getElementById('input-style') as HTMLSelectElement;

  userTopic = chatInput.value.trim();
  userStyle = styleInput?.value || "Children's book illustration, warm, friendly, soft colors";
  userCharacters = "Generate appropriate characters based on the story topic.";

  if (!userTopic) {
    setupStatusEl.textContent = 'Please enter a story idea in the chat.';
    setupStatusEl.classList.remove('hidden');
    return;
  }

  // Show user message in chat
  userMessageText.textContent = userTopic;
  userMessageEl.classList.remove('hidden');

  // UI Loading State
  setupStatusEl.classList.add('hidden');
  welcomeScreen.classList.add('hidden');
  comicSection.classList.remove('hidden');
  aiMessageText.textContent = 'Creating your 12-panel comic storyboard... This may take a moment.';
  btnCreateStory.disabled = true;
  btnCreateStory.classList.add('opacity-50');
  chatInput.value = '';

  try {
    const ai = new GoogleGenAI({apiKey});

    const prompt = `
      You are an expert comic book writer and visual storyteller.

      Story Idea: ${userTopic}
      Art Style: ${userStyle}

      Task: Create a complete 12-panel comic book with consistent characters and flowing narrative.

      IMPORTANT REQUIREMENTS:
      1. Create 2-4 main characters with VERY SPECIFIC, UNCHANGING visual descriptions
      2. Each character must have a UNIQUE, IDENTIFIABLE outfit they wear throughout
      3. The story must flow smoothly from panel to panel with clear cause-and-effect
      4. Each panel description must repeat the character's appearance details

      Return a JSON object with:
      - characterSheet: A detailed description of ALL characters. For each character include: name, age/type, hair (color, style, length), eyes (color), skin tone, outfit (specific colors and items), and any distinguishing features. Be EXTREMELY specific - e.g. "Maya: 10-year-old girl with long curly red hair in two ponytails with blue ribbons, bright green eyes, light skin with freckles on cheeks, wearing a yellow t-shirt with a rainbow on front, blue denim overalls, and red sneakers with white laces."
      - settingDescription: The main location/world where the story takes place with specific visual details
      - storySummary: A 2-3 sentence summary of the complete story arc
      - scenes: An array of exactly 12 panel objects

      Each scene object must have:
      - title: A short title for the panel (2-4 words)
      - description: A vivid visual description that MUST include: (1) The exact character appearance from the character sheet, (2) Their pose/action, (3) Their facial expression, (4) The background/setting, (5) What happened just before this moment. Start each description with the character names and their appearance.
      - dialogue: Character dialogue in format "Name: Words" (or "No dialogue" for silent panels)

      Story Structure:
      - Panels 1-2: Introduction - establish characters and setting
      - Panels 3-4: The problem or adventure begins
      - Panels 5-7: Rising action and challenges
      - Panels 8-10: Climax and turning point
      - Panels 11-12: Resolution and happy ending

      Make the story engaging for children with clear emotions and a positive message.
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            characterSheet: {type: Type.STRING},
            settingDescription: {type: Type.STRING},
            storySummary: {type: Type.STRING},
            scenes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: {type: Type.STRING},
                  description: {type: Type.STRING},
                  dialogue: {type: Type.STRING},
                },
                required: ["title", "description", "dialogue"],
              }
            }
          },
          required: ["characterSheet", "settingDescription", "storySummary", "scenes"]
        }
      }
    });

    const result = JSON.parse(response.text || '{}');

    if (!result.scenes || !Array.isArray(result.scenes) || result.scenes.length === 0) {
        throw new Error("Invalid script generated. Please try again.");
    }

    storyData = result;
    activeScenes = result.scenes;
    userCharacters = result.characterSheet;

    // Update AI message with story info
    aiMessageText.innerHTML = `
      <div class="mb-3">Here's your 12-panel comic storyboard for "<strong>${userTopic.substring(0, 50)}${userTopic.length > 50 ? '...' : ''}</strong>"!</div>
      <div class="bg-[#1E3A5F]/10 p-3 rounded-xl mb-3 border border-[#1E3A5F]/20">
        <p class="text-xs font-bold text-[#1E3A5F] mb-1">📖 Story Summary</p>
        <p class="text-sm">${storyData?.storySummary || ''}</p>
      </div>
      <details class="bg-[#F5B51A]/10 p-3 rounded-xl mb-3 cursor-pointer border border-[#F5B51A]/20">
        <summary class="text-xs font-bold text-[#D9A015] mb-1">🎭 Character Sheet (click to expand)</summary>
        <p class="text-xs mt-2 whitespace-pre-wrap text-[#1E3A5F]">${storyData?.characterSheet || userCharacters}</p>
      </details>
      <p class="text-sm">Click "Generate Panel" on each panel, or use "Generate All" to create all artwork at once.</p>
    `;
    renderScenes();
    btnCreateStory.disabled = false;
    btnCreateStory.classList.remove('opacity-50');

  } catch (e: any) {
    console.error(e);
    aiMessageText.textContent = "Error generating script: " + e.message;
    btnCreateStory.disabled = false;
    btnCreateStory.classList.remove('opacity-50');
  }
};

// --- Step 2: Render & Generate Images ---

// Panel colors - brand themed (navy & gold variations)
const panelColors = [
  { border: '#F5B51A', bg: '#FFFBEB' },  // Gold
  { border: '#1E3A5F', bg: '#F0F4F8' },  // Navy
  { border: '#D9A015', bg: '#FEF9E7' },  // Dark Gold
  { border: '#2A4A73', bg: '#E8EEF4' },  // Light Navy
  { border: '#FFCA3A', bg: '#FFFDF5' },  // Light Gold
  { border: '#152C4A', bg: '#F5F7FA' },  // Dark Navy
];

function renderScenes() {
  gridEl.innerHTML = activeScenes.map((scene, index) => {
    const color = panelColors[index % panelColors.length];
    return `
    <div class="bg-white rounded-2xl overflow-hidden shadow-xl flex flex-col h-full border-4 transition-all hover:scale-[1.02] hover:shadow-2xl" style="border-color: ${color.border}">
      <div class="p-3 flex justify-between items-center" style="background: ${color.bg}">
        <h3 class="font-bold text-[#1E3A5F] text-base truncate pr-2 font-['Permanent_Marker']">${scene.title || 'Untitled Panel'}</h3>
        <span class="text-xs font-bold text-white px-2 py-1 rounded-full shrink-0" style="background: ${color.border}">Panel ${index + 1}</span>
      </div>

      <div class="p-3 space-y-2 flex-grow bg-white">
        <!-- Editable Description Section -->
        <div class="text-sm text-[#1E3A5F]">
          <div class="flex justify-between items-center mb-1">
            <strong class="text-xs uppercase tracking-wide" style="color: ${color.border}">📖 Visual</strong>
            <button onclick="window.toggleEditDescription(${index})" id="edit-btn-${index}" class="text-[10px] px-2 py-0.5 rounded-full hover:bg-gray-100 transition-all" style="color: ${color.border}">
              ✏️ Edit
            </button>
          </div>
          <div id="desc-view-${index}" class="cursor-pointer hover:bg-gray-50 p-1 rounded transition-all" onclick="window.toggleEditDescription(${index})">
            ${scene.description || 'No description provided.'}
          </div>
          <div id="desc-edit-${index}" class="hidden">
            <textarea
              id="desc-textarea-${index}"
              class="w-full text-sm p-2 border-2 rounded-xl resize-none focus:ring-2 focus:outline-none"
              style="border-color: ${color.border}; min-height: 80px;"
              rows="4"
            >${scene.description || ''}</textarea>
            <div class="flex gap-2 mt-2">
              <button onclick="window.saveDescription(${index})" class="flex-1 text-xs py-1.5 px-3 rounded-lg text-white font-bold" style="background: ${color.border}">💾 Save</button>
              <button onclick="window.cancelEditDescription(${index})" class="text-xs py-1.5 px-3 rounded-lg border-2 font-bold" style="border-color: ${color.border}; color: ${color.border}">Cancel</button>
            </div>
          </div>
        </div>
        <!-- Editable Dialogue Section -->
        <div class="text-sm p-2 rounded-xl text-xs" style="background: ${color.bg}">
          <div class="flex justify-between items-center mb-1">
            <strong class="text-[10px] uppercase tracking-wide text-[#1E3A5F]">💬 Dialogue</strong>
            <button onclick="window.toggleEditDialogue(${index})" id="edit-dialogue-btn-${index}" class="text-[10px] px-2 py-0.5 rounded-full hover:bg-white/50 transition-all text-[#1E3A5F]">
              ✏️ Edit
            </button>
          </div>
          <div id="dialogue-view-${index}" class="whitespace-pre-wrap text-[#1E3A5F] cursor-pointer hover:bg-white/30 p-1 rounded transition-all" onclick="window.toggleEditDialogue(${index})">
            ${scene.dialogue || 'No dialogue.'}
          </div>
          <div id="dialogue-edit-${index}" class="hidden">
            <textarea
              id="dialogue-textarea-${index}"
              class="w-full text-xs p-2 border-2 border-[#1E3A5F] rounded-xl resize-none focus:ring-2 focus:outline-none bg-white"
              style="min-height: 60px;"
              rows="3"
            >${scene.dialogue || ''}</textarea>
            <div class="flex gap-2 mt-2">
              <button onclick="window.saveDialogue(${index})" class="flex-1 text-xs py-1.5 px-3 rounded-lg text-white font-bold bg-[#1E3A5F]">💾 Save</button>
              <button onclick="window.cancelEditDialogue(${index})" class="text-xs py-1.5 px-3 rounded-lg border-2 border-[#1E3A5F] text-[#1E3A5F] font-bold">Cancel</button>
            </div>
          </div>
        </div>
      </div>

      <div class="relative w-full flex items-center justify-center group overflow-hidden" style="background: ${color.bg}; aspect-ratio: 3/4; min-height: 320px;">
        <img id="img-${index}" class="absolute inset-0 w-full h-full object-cover hidden" alt="Panel ${index + 1}" />
        <div id="placeholder-${index}" class="text-center p-4" style="color: ${color.border}">
          <svg class="w-16 h-16 mx-auto mb-2 opacity-40" fill="currentColor" viewBox="0 0 24 24"><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>
          <span class="text-sm font-bold">Click to generate!</span>
          ${referenceImageBase64 ? '<div class="ref-indicator hidden mt-2 text-[10px] text-[#58D68D] font-bold border-2 border-[#58D68D] bg-[#58D68D]/10 rounded-full px-2 py-1 inline-block">✓ Reference Image</div>' : ''}
        </div>
        <div id="loader-${index}" class="absolute inset-0 bg-white/80 flex items-center justify-center hidden backdrop-blur-sm">
           <div class="animate-spin rounded-full h-10 w-10 border-4 border-t-transparent" style="border-color: ${color.border}; border-top-color: transparent;"></div>
        </div>
      </div>

      <div class="p-3" style="background: ${color.bg}">
        <button
          onclick="window.generatePanel(${index})"
          id="btn-${index}"
          class="w-full text-white font-bold py-3 px-4 rounded-xl transition-all text-sm flex items-center justify-center gap-2 shadow-lg hover:scale-105 hover:shadow-xl"
          style="background: linear-gradient(135deg, ${color.border}, ${color.border}dd)"
        >
          <span>✨ Generate Panel</span>
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"></path></svg>
        </button>
        <p id="status-${index}" class="text-xs text-center mt-2 text-[#FF6B9D] font-bold min-h-[16px] break-words px-2"></p>
      </div>
    </div>
  `;
  }).join('');
  
  // Show indicators if ref image is active
  if (referenceImageBase64) {
      document.querySelectorAll('.ref-indicator').forEach(el => el.classList.remove('hidden'));
  }
}

function setPanelLoading(index: number, isLoading: boolean) {
  const btn = document.getElementById(`btn-${index}`) as HTMLButtonElement;
  const loader = document.getElementById(`loader-${index}`) as HTMLDivElement;
  const status = document.getElementById(`status-${index}`) as HTMLParagraphElement;
  
  if (btn) btn.disabled = isLoading;
  if (loader) loader.classList.toggle('hidden', !isLoading);
  if (status) status.textContent = ''; // Clear previous errors
}

// Make accessible to onclick
(window as any).generatePanel = async (index: number) => {
  const apiKey = process.env.API_KEY;
  if (!apiKey) {
    alert('API key missing.');
    return;
  }

  const scene = activeScenes[index];
  setPanelLoading(index, true);
  
  try {
    const ai = new GoogleGenAI({apiKey});
    
    // Construct Prompt
    const parts: any[] = [];
    
    let referenceContext = "";
    if (referenceImageBase64) {
      // remove data:image/png;base64, prefix
      const base64Data = referenceImageBase64.split(',')[1];
      const mimeType = referenceImageBase64.split(';')[0].split(':')[1];
      
      parts.push({
        inlineData: {
          data: base64Data,
          mimeType: mimeType
        }
      });
      referenceContext = "The FIRST image provided is a CHARACTER REFERENCE SHEET. You MUST copy the character's appearance from this reference image exactly in every detail.";
    }

    // Build story context from surrounding panels
    const prevPanel = index > 0 ? activeScenes[index - 1] : null;
    const nextPanel = index < activeScenes.length - 1 ? activeScenes[index + 1] : null;

    const storyContext = storyData ? `
      **STORY OVERVIEW**: ${storyData.storySummary}
      **SETTING**: ${storyData.settingDescription}
    ` : '';

    const panelContext = `
      ${prevPanel ? `PREVIOUS PANEL (${index}): ${prevPanel.title} - ${prevPanel.description.substring(0, 150)}...` : 'This is the FIRST panel - establish the characters clearly.'}
      ${nextPanel ? `NEXT PANEL (${index + 2}): ${nextPanel.title} - ${nextPanel.description.substring(0, 100)}...` : 'This is the FINAL panel - show resolution.'}
    `;

    const promptText = `
      You are a professional comic book artist creating Panel ${index + 1} of a 12-panel comic story.

      ${referenceContext}

      ==== MANDATORY ART STYLE ====
      ${userStyle}
      You MUST maintain this EXACT art style. Do not deviate or mix styles.

      ==== CHARACTER REFERENCE SHEET (FOLLOW EXACTLY) ====
      ${userCharacters}
      ${referenceImageBase64 ? '(The attached image is the PRIMARY visual reference - match it exactly)' : ''}

      CRITICAL: Characters must look IDENTICAL in every panel:
      - Same hair color, style, and length
      - Same eye color
      - Same skin tone
      - Same outfit (exact colors and items)
      - Same distinguishing features

      ${storyContext}

      ==== STORY FLOW ====
      ${panelContext}

      ==== CURRENT PANEL (${index + 1}/12) ====
      Title: ${scene.title}

      Scene Description: ${scene.description}

      Dialogue for speech bubbles: ${scene.dialogue || 'No dialogue'}

      ==== DRAWING INSTRUCTIONS ====
      1. Use ONLY the specified art style consistently
      2. Draw characters EXACTLY as described in the character sheet
      3. Show clear facial expressions matching the scene emotion
      4. **INCLUDE SPEECH BUBBLES**: If there is dialogue, draw clean white speech bubbles with black text containing the dialogue. Position speech bubbles near the speaking character's head. Use a clear, readable comic font style. Make sure the text is legible and properly sized.
      5. Make the scene connect naturally to previous and next panels
      6. Use consistent background elements from the setting description
      7. Frame the composition to show important story moments clearly
      8. Create a clean, publishable illustration suitable for a children's book
      9. Keep consistent panel composition - characters should be clearly visible with proper framing
    `;

    parts.push({ text: promptText });

    const response = await ai.models.generateContent({
        model: 'models/gemini-3-pro-image-preview',
        contents: { parts: parts },
        config: {
            responseModalities: ['TEXT', 'IMAGE'],
            imageConfig: {
              aspectRatio: '3:4'
            }
        }
    });

    // Parse Response
    let imageUrl = '';
    let textResponse = '';
    
    if (response.candidates && response.candidates[0].content && response.candidates[0].content.parts) {
        for (const part of response.candidates[0].content.parts) {
            if (part.inlineData) {
                imageUrl = `data:image/png;base64,${part.inlineData.data}`;
            } else if (part.text) {
                textResponse += part.text;
            }
        }
    }

    if (!imageUrl) {
        if (textResponse) {
          throw new Error(`Model Refusal: ${textResponse.slice(0, 100)}...`);
        }
        throw new Error("No image generated.");
    }

    // Display Image
    const imgEl = document.getElementById(`img-${index}`) as HTMLImageElement;
    const placeholderEl = document.getElementById(`placeholder-${index}`) as HTMLDivElement;

    if (imgEl && placeholderEl) {
        imgEl.src = imageUrl;
        imgEl.classList.remove('hidden');
        placeholderEl.style.display = 'none';
    }

  } catch (e: any) {
    console.error(e);
    const status = document.getElementById(`status-${index}`) as HTMLParagraphElement;
    const msg = e.message || "Generation failed";
    if (status) status.textContent = msg;
  } finally {
    setPanelLoading(index, false);
  }
};

// --- Generate All Panels Sequentially ---
(window as any).generateAllPanels = async () => {
  const btnGenerateAll = document.getElementById('btn-generate-all') as HTMLButtonElement;
  if (btnGenerateAll) {
    btnGenerateAll.disabled = true;
    btnGenerateAll.textContent = '⏳ Generating...';
  }

  for (let i = 0; i < activeScenes.length; i++) {
    const imgEl = document.getElementById(`img-${i}`) as HTMLImageElement;
    // Skip if already generated
    if (imgEl && !imgEl.classList.contains('hidden')) continue;

    try {
      await (window as any).generatePanel(i);
      // Small delay between generations to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 500));
    } catch (e) {
      console.error(`Failed to generate panel ${i + 1}:`, e);
    }
  }

  if (btnGenerateAll) {
    btnGenerateAll.disabled = false;
    btnGenerateAll.textContent = '🎨 Generate All';
  }
};

// --- Download All Generated Panels ---
(window as any).downloadAllPanels = async () => {
  const btnDownloadAll = document.getElementById('btn-download-all') as HTMLButtonElement;
  if (btnDownloadAll) {
    btnDownloadAll.disabled = true;
    btnDownloadAll.textContent = '📥 Downloading...';
  }

  let downloadedCount = 0;

  for (let i = 0; i < activeScenes.length; i++) {
    const imgEl = document.getElementById(`img-${i}`) as HTMLImageElement;
    // Only download generated panels
    if (imgEl && !imgEl.classList.contains('hidden')) {
      try {
        await (window as any).downloadPanel(i);
        downloadedCount++;
        // Small delay between downloads
        await new Promise(resolve => setTimeout(resolve, 300));
      } catch (e) {
        console.error(`Failed to download panel ${i + 1}:`, e);
      }
    }
  }

  if (btnDownloadAll) {
    btnDownloadAll.disabled = false;
    btnDownloadAll.textContent = '📥 Download All';
  }

  if (downloadedCount === 0) {
    alert('No panels to download. Please generate panels first.');
  }
};

// Start
init();