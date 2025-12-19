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

// --- State ---
let activeScenes: Scene[] = [];
let referenceImageBase64: string | null = null;
let userTopic = "";
let userCharacters = "";
let userStyle = "";

// --- DOM Elements ---
const gridEl = document.getElementById('comic-grid') as HTMLDivElement;
const comicSection = document.getElementById('comic-section') as HTMLDivElement;
const setupPanel = document.getElementById('setup-panel') as HTMLDivElement;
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

// --- Step 1: Generate Script ---
(window as any).createStoryboard = async () => {
  const apiKey = process.env.API_KEY;
  if (!apiKey) {
    setupStatusEl.textContent = 'Please add your API Key first (top right).';
    await openApiKeyDialog();
    return;
  }

  // Get Inputs
  const topicInput = document.getElementById('input-topic') as HTMLTextAreaElement;
  const charsInput = document.getElementById('input-characters') as HTMLTextAreaElement;
  const styleInput = document.getElementById('input-style') as HTMLInputElement;

  userTopic = topicInput.value.trim();
  userCharacters = charsInput.value.trim();
  userStyle = styleInput.value.trim();

  if (!userTopic || !userCharacters || !userStyle) {
    setupStatusEl.textContent = 'Please fill in all fields (Topic, Characters, Style).';
    return;
  }

  // UI Loading State
  setupStatusEl.textContent = 'Generating your story script... This may take a few seconds.';
  btnCreateStory.disabled = true;
  btnCreateStory.classList.add('opacity-50');

  try {
    const ai = new GoogleGenAI({apiKey});

    const prompt = `
      You are an expert comic book writer.
      
      Topic: ${userTopic}
      Characters: ${userCharacters}
      
      Task: Create a 9-panel comic book script based on the topic and characters.
      Structure the story with a clear arc:
      - Panels 1-3: Beginning (Introduction & Inciting Incident)
      - Panels 4-6: Middle (Rising Action & Conflict)
      - Panels 7-9: End (Climax & Resolution)
      
      Ensure the story flows logically from one panel to the next.
      
      Return a JSON array of exactly 9 objects.
      
      Each object must have:
      - title: A short title for the panel.
      - description: A vivid, detailed visual description of the scene. You MUST explicitly describe what the characters are wearing and doing in every panel to ensure visual consistency.
      - dialogue: The dialogue script for the panel. Format it like "Character: Words".
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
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
      }
    });

    const scriptJson = JSON.parse(response.text || '[]');
    
    if (!Array.isArray(scriptJson) || scriptJson.length === 0) {
        throw new Error("Invalid script generated. Please try again.");
    }

    activeScenes = scriptJson;
    
    // Transition UI
    setupPanel.classList.add('hidden');
    comicSection.classList.remove('hidden');
    renderScenes();

  } catch (e: any) {
    console.error(e);
    setupStatusEl.textContent = "Error generating script: " + e.message;
    btnCreateStory.disabled = false;
    btnCreateStory.classList.remove('opacity-50');
  }
};

// --- Step 2: Render & Generate Images ---

function renderScenes() {
  gridEl.innerHTML = activeScenes.map((scene, index) => `
    <div class="bg-[#353739] rounded-xl overflow-hidden shadow-lg flex flex-col h-full border border-gray-600 transition-transform hover:border-gray-500">
      <div class="p-4 bg-[#2a2b2e] border-b border-gray-600 flex justify-between items-center">
        <h3 class="font-bold text-white text-lg truncate pr-2">${scene.title || 'Untitled Panel'}</h3>
        <span class="text-xs font-mono text-gray-500 shrink-0">PANEL ${index + 1}</span>
      </div>
      
      <div class="p-4 space-y-3 flex-grow">
        <div class="text-sm text-gray-300">
          <strong class="text-yellow-500 block text-xs uppercase tracking-wide mb-1">Visual</strong>
          ${scene.description || 'No description provided.'}
        </div>
        <div class="text-sm text-gray-300 bg-[#1E1F20] p-3 rounded border border-gray-700 font-mono text-xs">
          <strong class="text-blue-400 block text-[10px] uppercase tracking-wide mb-1">Dialogue</strong>
          <div class="whitespace-pre-wrap">${scene.dialogue || 'No dialogue.'}</div>
        </div>
      </div>

      <div class="relative w-full aspect-square bg-[#1E1F20] border-t border-b border-gray-700 flex items-center justify-center group overflow-hidden">
        <img id="img-${index}" class="w-full h-full object-cover hidden" alt="Panel ${index + 1}" />
        <div id="placeholder-${index}" class="text-gray-600 text-center p-4">
          <svg class="w-12 h-12 mx-auto mb-2 opacity-20" fill="currentColor" viewBox="0 0 24 24"><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>
          <span class="text-xs">Waiting to generate</span>
          ${referenceImageBase64 ? '<div class="ref-indicator hidden mt-2 text-[10px] text-green-400 font-mono border border-green-900 bg-green-900/20 rounded px-1 inline-block">Ref Image Active</div>' : ''}
        </div>
        <div id="loader-${index}" class="absolute inset-0 bg-black/50 flex items-center justify-center hidden backdrop-blur-sm">
           <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-yellow-500"></div>
        </div>
      </div>

      <div class="p-4 bg-[#2a2b2e] border-t border-gray-600">
        <button 
          onclick="window.generatePanel(${index})"
          id="btn-${index}"
          class="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-2 px-4 rounded transition-colors text-sm flex items-center justify-center gap-2"
        >
          <span>Generate Panel</span>
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z"></path></svg>
        </button>
        <p id="status-${index}" class="text-xs text-center mt-2 text-red-400 min-h-[16px] break-words px-2"></p>
      </div>
    </div>
  `).join('');
  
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

    const promptText = `
      You are a professional comic book artist known for perfect character consistency.
      
      ${referenceContext}

      **STRICT VISUAL STYLE**: ${userStyle}
      (Maintain this art style exactly across all panels).
      
      **CHARACTER DESIGN SHEET**:
      ${userCharacters}
      ${referenceImageBase64 ? '(Use the attached image as the primary visual source for the main character)' : ''}
      (It is CRITICAL that the characters look exactly as described above in every panel. Do not change their clothes or features unless the story demands it).
      
      **PANEL CONTEXT**:
      This is Panel ${index + 1} of a 9-panel story.
      
      **SCENE ACTION**: 
      ${scene.description}
      
      **DIALOGUE** (Must be in speech bubbles):
      ${scene.dialogue}
      
      **INSTRUCTIONS**:
      1. Draw the scene with the specific art style.
      2. Ensure characters match their design sheet exactly.
      3. Place dialogue in speech bubbles clearly.
      4. Make the composition dynamic and cinematic.
    `;

    parts.push({ text: promptText });

    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: { parts: parts },
        config: {
            imageConfig: {
              aspectRatio: '1:1'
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
        placeholderEl.classList.add('hidden');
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

// Start
init();