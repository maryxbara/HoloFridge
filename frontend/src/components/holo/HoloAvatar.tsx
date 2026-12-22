/**
 * Holo Avatar Component
 * 3D avatar with animations, lighting, and web fallback
 */

import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/hooks/useTheme';
import { spacing } from '@/theme';
import { GLView } from 'expo-gl';
import { Renderer, THREE } from 'expo-three';
import { Asset } from 'expo-asset';

// Import loaders - web-compatible imports with lazy loading
let GLTFLoader: any;
let DRACOLoader: any;
let loadersLoaded = false;

// Function to load three.js loaders lazily
const loadThreeLoaders = () => {
  if (loadersLoaded) {
    return { GLTFLoader, DRACOLoader };
  }

  try {
    // Try multiple import strategies for web and native compatibility
    const loadStrategies = [
      // Strategy 1: Direct require (works on native)
      () => {
        const gltfModule = require('three/examples/jsm/loaders/GLTFLoader');
        const dracoModule = require('three/examples/jsm/loaders/DRACOLoader');
        return {
          GLTFLoader: gltfModule.GLTFLoader || gltfModule.default || gltfModule,
          DRACOLoader: dracoModule.DRACOLoader || dracoModule.default || dracoModule,
        };
      },
      // Strategy 2: With .js extension (works on web)
      () => {
        const gltfModule = require('three/examples/jsm/loaders/GLTFLoader.js');
        const dracoModule = require('three/examples/jsm/loaders/DRACOLoader.js');
        return {
          GLTFLoader: gltfModule.GLTFLoader || gltfModule.default || gltfModule,
          DRACOLoader: dracoModule.DRACOLoader || dracoModule.default || dracoModule,
        };
      },
    ];

    for (const strategy of loadStrategies) {
      try {
        const loaders = strategy();
        GLTFLoader = loaders.GLTFLoader;
        DRACOLoader = loaders.DRACOLoader;
        loadersLoaded = true;
        return { GLTFLoader, DRACOLoader };
      } catch (err) {
        // Try next strategy
        continue;
      }
    }
    
    throw new Error('All loader loading strategies failed');
  } catch (error) {
    console.warn('3D loaders not available:', error);
    return { GLTFLoader: null, DRACOLoader: null };
  }
};

/**
 * Creates a friendly fridge avatar using primitive geometries.
 * Defined outside component to avoid re-creation on every render.
 */
function buildFriendlyFridgeAvatar() {
  const group = new THREE.Group();

  const createRoundedBox = (width: number, height: number, depth: number, segments?: number, radius?: number) => {
    return new THREE.BoxGeometry(width, height, depth, segments || 1);
  };

  const bodyGeometry = createRoundedBox(1.2, 2.3, 0.9, 20, 0.55);
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 0.8, metalness: 0.0 });
  const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
  body.position.y = 0;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const dividerGeometry = new THREE.PlaneGeometry(1.05, 0.01);
  const dividerMaterial = new THREE.MeshStandardMaterial({ color: 0xd5dbe6 });
  const divider = new THREE.Mesh(dividerGeometry, dividerMaterial);
  divider.position.set(0, 0.1, 0.46);
  group.add(divider);

  const handleMaterial = new THREE.MeshStandardMaterial({
    color: 0xe7eef6, emissive: new THREE.Color(0xa6f5e8), emissiveIntensity: 0.7,
  });
  const handleGeometry = createRoundedBox(0.12, 0.55, 0.08, 8, 0.08);
  const upperHandle = new THREE.Mesh(handleGeometry, handleMaterial);
  upperHandle.position.set(-0.45, 0.6, 0.45);
  group.add(upperHandle);
  const lowerHandle = upperHandle.clone();
  lowerHandle.position.set(-0.45, -0.2, 0.45);
  group.add(lowerHandle);

  const glowPanelGeometry = createRoundedBox(0.7, 0.25, 0.1, 10, 0.06);
  const glowPanelMaterial = new THREE.MeshStandardMaterial({
    color: 0xA6F5E8, emissive: new THREE.Color(0xA6F5E8), emissiveIntensity: 2.0,
  });
  const glowPanel = new THREE.Mesh(glowPanelGeometry, glowPanelMaterial);
  glowPanel.position.set(0.5, -0.15, 0.45);
  group.add(glowPanel);

  const glowStripGeometry = createRoundedBox(0.08, 0.3, 0.1, 8, 0.04);
  const glowStripMaterial = new THREE.MeshStandardMaterial({
    color: 0xA6F5E8, emissive: new THREE.Color(0xA6F5E8), emissiveIntensity: 1.5,
  });
  const glowStrip = new THREE.Mesh(glowStripGeometry, glowStripMaterial);
  glowStrip.position.set(-0.45, -0.2, 0.48);
  group.add(glowStrip);

  const armMaterial = new THREE.MeshStandardMaterial({ color: 0xf5f7fb });
  const armGeometry = new THREE.CylinderGeometry(0.09, 0.09, 1.1, 24);
  const leftArm = new THREE.Mesh(armGeometry, armMaterial);
  leftArm.position.set(-0.75, 0.2, 0);
  leftArm.rotation.z = Math.PI / 2.2;
  group.add(leftArm);
  const rightArm = leftArm.clone();
  rightArm.position.x = 0.75;
  rightArm.rotation.z = -Math.PI / 2.2;
  group.add(rightArm);

  const handMaterial = new THREE.MeshStandardMaterial({ color: 0xa5b3b8, roughness: 0.7 });
  const handGeometry = new THREE.SphereGeometry(0.23, 32, 32);
  const leftHand = new THREE.Mesh(handGeometry, handMaterial);
  leftHand.position.set(-1.05, 0.75, 0);
  leftHand.scale.set(1, 0.8, 0.9);
  leftHand.rotation.z = -0.3;
  group.add(leftHand);
  const rightHand = leftHand.clone();
  rightHand.position.set(1.05, 0.75, 0);
  rightHand.rotation.z = 0.3;
  group.add(rightHand);

  const footGeometry = createRoundedBox(0.35, 0.18, 0.4, 8, 0.09);
  const footMaterial = new THREE.MeshStandardMaterial({ color: 0x8fa19f });
  const leftFoot = new THREE.Mesh(footGeometry, footMaterial);
  leftFoot.position.set(-0.25, -1.1, 0);
  group.add(leftFoot);
  const rightFoot = leftFoot.clone();
  rightFoot.position.x = 0.25;
  group.add(rightFoot);

  const eyeGeometry = new THREE.SphereGeometry(0.12, 32, 32);
  const eyeMaterial = new THREE.MeshStandardMaterial({ color: 0x111111 });
  const leftEye = new THREE.Mesh(eyeGeometry, eyeMaterial);
  leftEye.position.set(-0.32, 0.6, 0.33);
  group.add(leftEye);
  const rightEye = leftEye.clone();
  rightEye.position.x = 0.32;
  group.add(rightEye);

  const eyeHighlightGeometry = new THREE.SphereGeometry(0.04, 16, 16);
  const highlightMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1 });
  const leftHighlight = new THREE.Mesh(eyeHighlightGeometry, highlightMaterial);
  leftHighlight.position.set(-0.26, 0.66, 0.38);
  group.add(leftHighlight);
  const rightHighlight = leftHighlight.clone();
  rightHighlight.position.x = 0.38;
  group.add(rightHighlight);

  const mouthGeometry = new THREE.RingGeometry(0.08, 0.14, 24, 1, Math.PI * 0.05, Math.PI * 0.9);
  const mouthMaterial = new THREE.MeshStandardMaterial({ color: 0x222222, side: THREE.DoubleSide });
  const mouth = new THREE.Mesh(mouthGeometry, mouthMaterial);
  mouth.position.set(0, 0.35, 0.37);
  mouth.rotation.x = Math.PI;
  group.add(mouth);

  const cheekGeometry = new THREE.SphereGeometry(0.08, 16, 16);
  const cheekMaterial = new THREE.MeshStandardMaterial({ color: 0xf8d7d2 });
  const leftCheek = new THREE.Mesh(cheekGeometry, cheekMaterial);
  leftCheek.position.set(-0.55, 0.4, 0.38);
  group.add(leftCheek);
  const rightCheek = leftCheek.clone();
  rightCheek.position.x = 0.55;
  group.add(rightCheek);

  (group as any).handMeshes = [leftHand, rightHand];
  return group;
}

interface HoloAvatarProps {
  /** Animation state: 'idle' | 'talking' | 'listening' | 'thinking' */
  animationState?: 'idle' | 'talking' | 'listening' | 'thinking';
  /** Auto-rotate the model */
  autoRotate?: boolean;
  /** Scale multiplier */
  scale?: number;
}

export const HoloAvatar: React.FC<HoloAvatarProps> = ({
  animationState = 'idle',
  autoRotate = false,
  scale = 1.0,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const [isWebGLSupported, setIsWebGLSupported] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modelLoaded, setModelLoaded] = useState(false);
  
  const glRef = useRef<WebGLRenderingContext | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const modelRef = useRef<THREE.Group | null>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const animationIdRef = useRef<number | null>(null);
  const clockRef = useRef<THREE.Clock>(new THREE.Clock());
  const handleResizeRef = useRef<(() => void) | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const renderTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  // Lighting refs
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const ambientLightRef = useRef<THREE.AmbientLight | null>(null);

  // Cleanup on unmount - ensures 3D resources are properly disposed
  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
      if (renderTimeoutRef.current) {
        clearTimeout(renderTimeoutRef.current);
        renderTimeoutRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') {
      try {
        if (typeof document !== 'undefined') {
          const canvas = document.createElement('canvas');
          const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl') || canvas.getContext('webgl2');
          const supported = !!gl;
          setIsWebGLSupported(supported);
          console.log('WebGL support check:', supported);
          if (!supported) {
            console.warn('WebGL not supported, will use fallback');
          }
        } else {
          setIsWebGLSupported(false);
        }
      } catch (error) {
        console.warn('WebGL check failed:', error);
        setIsWebGLSupported(false);
      }
    } else {
      // On native, assume WebGL is supported
      setIsWebGLSupported(true);
    }
  }, []);

  const onContextCreate = async (gl: WebGLRenderingContext) => {
    let cleanup: (() => void) | null = null;
    let renderer: Renderer | null = null;
    let scene: THREE.Scene | null = null;
    
    try {
      console.log('🎨 GL Context created, initializing 3D scene...');
      // Initialize 3D scene
      glRef.current = gl;
      setIsLoading(true);
      setError(null);

      // Initialize renderer with transparent background - only Holo visible
      renderer = new Renderer({ gl, alpha: true }); // Alpha for transparent background
      renderer.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight);
      renderer.setPixelRatio(Platform.OS === 'web' ? window.devicePixelRatio : 1);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setClearColor(0x000000, 0); // Transparent background
      rendererRef.current = renderer;

      // Create scene with transparent background - only Holo visible
      scene = new THREE.Scene();
      scene.background = null; // Transparent background
      sceneRef.current = scene;

      // Setup camera with better positioning for centered model view
      const aspect = gl.drawingBufferWidth / gl.drawingBufferHeight;
      const camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 1000);
      // Camera positioned to show full character (1:1 aspect like photo)
      camera.position.set(0, 0.2, 3.5); // Slightly higher and further back to see full character
      camera.lookAt(0, 0.2, 0); // Look at center of character
      cameraRef.current = camera;
      
      // Handle resize
      const handleResize = () => {
        if (glRef.current && cameraRef.current && rendererRef.current) {
          const width = glRef.current.drawingBufferWidth;
          const height = glRef.current.drawingBufferHeight;
          cameraRef.current.aspect = width / height;
          cameraRef.current.updateProjectionMatrix();
          rendererRef.current.setSize(width, height);
        }
      };
      handleResizeRef.current = handleResize;
      
      // Listen for resize events (web only)
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.addEventListener('resize', handleResize);
      }

      // Setup lighting to match the reference image
      // Turquoise rim light (back) - stronger for the glow effect
      const rimLight = new THREE.DirectionalLight(0xA6F5E8, 1.5);
      rimLight.position.set(-2, 0.5, -2);
      rimLight.castShadow = true;
      scene.add(rimLight);
      rimLightRef.current = rimLight;

      // Soft white key light (front) - main illumination
      const keyLight = new THREE.DirectionalLight(0xFFFFFF, 1.0);
      keyLight.position.set(2, 1, 2);
      keyLight.castShadow = true;
      scene.add(keyLight);
      keyLightRef.current = keyLight;

      // Ambient fill - brighter for better visibility (like photo with black background)
      const ambientLight = new THREE.AmbientLight(0xFFFFFF, 0.7); // Brighter ambient
      scene.add(ambientLight);
      ambientLightRef.current = ambientLight;
      
      // Add subtle rim light from behind for depth
      const backLight = new THREE.DirectionalLight(0xA6F5E8, 0.8);
      backLight.position.set(0, 0.5, -3);
      scene.add(backLight);

      // Turquoise glow point light - positioned at handle area (lower front)
      // This creates the glowing handle effect from the reference
      const handleGlowLight = new THREE.PointLight(0xA6F5E8, 1.2, 3);
      handleGlowLight.position.set(0, -0.5, 0.3); // Lower front position for handle glow
      scene.add(handleGlowLight);
      
      // Additional turquoise accent light for the glow effect
      const accentGlow = new THREE.PointLight(0xA6F5E8, 0.8, 4);
      accentGlow.position.set(0, -0.3, 0);
      scene.add(accentGlow);

      // Always use procedural avatar for now (matches reference image)
      
      // Load asset using Expo's Asset system (for GLB model fallback)
      const loadModel = async () => {
        // Load loaders lazily
        const { GLTFLoader: LoaderClass, DRACOLoader: DracoLoaderClass } = loadThreeLoaders();
        
        // Check if loaders are available
        if (!LoaderClass) {
          throw new Error('GLTFLoader not available on this platform');
        }
        
        // Load 3D model from GLB (original pipeline)
        const loader = new LoaderClass();
        
        // Setup Draco loader for compressed models (web only, native handles automatically)
        if (Platform.OS === 'web' && DracoLoaderClass) {
          try {
            const dracoLoader = new DracoLoaderClass();
            // Use CDN for Draco decoder files
            dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
            loader.setDRACOLoader(dracoLoader);
          } catch (err) {
            console.warn('DRACOLoader not available, model may not be compressed:', err);
          }
        }
        
        try {
          const modelModule = require('@/assets/3d/Holo.glb');
          const asset = Asset.fromModule(modelModule);
          
          // Download asset if needed (for native platforms)
          if (!asset.downloaded) {
            await asset.downloadAsync();
          }
          
          // Get the URI - works for both web and native
          const modelUri = asset.localUri || asset.uri;
          
          if (!modelUri) {
            throw new Error('Failed to resolve model URI');
          }

          loader.load(
            modelUri,
            (gltf: any) => {
              if (!scene) {
                setError('Scene not initialized');
                setIsLoading(false);
                return;
              }
              
              const model = gltf.scene;
              
              // Calculate bounding box to center and scale the model properly
              const box = new THREE.Box3().setFromObject(model);
              const center = box.getCenter(new THREE.Vector3());
              const size = box.getSize(new THREE.Vector3());
              
              // Calculate the maximum dimension for scaling
              const maxDim = Math.max(size.x, size.y, size.z);
              // Scale to fit nicely in the view - larger target for better visibility
              const targetSize = 2.2;
              const modelScale = (targetSize / maxDim) * scale;
              
              // Center the model at origin
              model.position.x = -center.x * modelScale;
              model.position.y = -center.y * modelScale;
              model.position.z = -center.z * modelScale;
              
              // Apply scale
              model.scale.set(modelScale, modelScale, modelScale);
              
              // Ensure model is visible - check if scale is reasonable
              if (modelScale < 0.01 || modelScale > 100) {
                console.warn('Model scale seems incorrect:', modelScale, 'Using default scale');
                model.scale.set(scale, scale, scale);
                model.position.set(0, 0, 0);
              }
              
              model.castShadow = true;
              model.receiveShadow = true;
              
              // Enable shadows and optimize materials with turquoise glow effect
              model.traverse((child: THREE.Object3D) => {
                if (child instanceof THREE.Mesh) {
                  child.castShadow = true;
                  child.receiveShadow = true;
                  
                  // Optimize materials and add glow effect to handle/emissive parts
                  if (child.material) {
                    const materials = Array.isArray(child.material) ? child.material : [child.material];
                    materials.forEach((mat) => {
                      if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
                        // Enhance material properties for better appearance
                        mat.needsUpdate = true;
                        
                        // Check if this is the handle or glow part (by name or position)
                        const childName = (child.name || '').toLowerCase();
                        const childY = child.position.y;
                        
                        // If it's likely the handle area (lower part), add emissive glow
                        if (childName.includes('handle') || childName.includes('glow') || 
                            (childY < -0.2 && childY > -0.8)) {
                          mat.emissive = new THREE.Color(0xA6F5E8);
                          mat.emissiveIntensity = 0.8;
                          mat.needsUpdate = true;
                        }
                      }
                    });
                  }
                }
              });

              scene.add(model);
              modelRef.current = model;
              
              // Force render update to ensure model is visible
              if (rendererRef.current && sceneRef.current && cameraRef.current) {
                // Ensure model is visible before rendering
                if (modelRef.current) {
                  modelRef.current.visible = true;
                }
                rendererRef.current.render(sceneRef.current, cameraRef.current);
              }
              
              // Log model info for debugging
              console.log('Model added to scene:', {
                position: model.position,
                scale: model.scale,
                visible: model.visible,
                children: model.children.length
              });

              // Setup animations - create waving animation for hands
              const mixer = new THREE.AnimationMixer(model);
              mixerRef.current = mixer;

              // Find and play model animations if available
              if (gltf.animations && Array.isArray(gltf.animations) && gltf.animations.length > 0) {
                // Find idle and talking animations
                const idleAnim = gltf.animations.find((anim: THREE.AnimationClip) => {
                  const animName = (anim.name || '').toLowerCase();
                  return animName.includes('idle') || 
                    animName.includes('breath') ||
                    animName.includes('wave');
                });
                const talkingAnim = gltf.animations.find((anim: THREE.AnimationClip) => {
                  const animName = (anim.name || '').toLowerCase();
                  return animName.includes('talk') || 
                    animName.includes('speak');
                });

                if (idleAnim) {
                  const action = (mixer as any).clipAction(idleAnim, model);
                  action.setLoop(THREE.LoopRepeat);
                  action.play();
                }

                if (talkingAnim && animationState === 'talking') {
                  const action = (mixer as any).clipAction(talkingAnim, model);
                  action.setLoop(THREE.LoopRepeat);
                  action.play();
                }
              }
              
              // Create waving animation for hands (friendly gesture)
              // Find hand bones/meshes and animate them
              const handMeshes: THREE.Mesh[] = [];
              model.traverse((child: THREE.Object3D) => {
                const childName = (child.name || '').toLowerCase();
                if ((childName.includes('hand') || childName.includes('arm')) && child instanceof THREE.Mesh) {
                  handMeshes.push(child);
                }
              });
              
              // Store hand references for animation
              if (handMeshes.length > 0) {
                (model as any).handMeshes = handMeshes;
              }

              setModelLoaded(true);
              setIsLoading(false);
            },
            (progress: any) => {
              // Loading progress (optional: can add progress indicator here)
              // if (progress.total > 0) {
              //   const percent = (progress.loaded / progress.total) * 100;
              // }
            },
            (error: any) => {
              console.error('Error loading 3D model:', error);
              console.error('Error details:', {
                message: error?.message,
                stack: error?.stack,
                type: typeof error,
              });
              setError(`Failed to load 3D model: ${error?.message || 'Unknown error'}`);
              setIsLoading(false);
            }
          );
        } catch (err) {
          console.error('Error loading model asset:', err);
          console.error('Error details:', {
            message: err instanceof Error ? err.message : String(err),
            stack: err instanceof Error ? err.stack : undefined,
          });
          setError(err instanceof Error ? err.message : 'Failed to load model asset');
          setIsLoading(false);
        }
      };
      
      // Always use procedural avatar (it's more reliable)
      const useProceduralAvatar = true;
      
      if (useProceduralAvatar) {
        try {
          console.log('Creating procedural Holo avatar...');
          const proceduralModel = buildFriendlyFridgeAvatar();
          
          // Center and scale the model properly
          const box = new THREE.Box3().setFromObject(proceduralModel);
          const center = box.getCenter(new THREE.Vector3());
          const size = box.getSize(new THREE.Vector3());
          
          // Scale to fit nicely in view - make it larger and more visible
          const maxDim = Math.max(size.x, size.y, size.z);
          const targetSize = 2.5; // Larger target size for better visibility
          const modelScale = (targetSize / maxDim) * scale;
          
          // Center the model at origin
          proceduralModel.position.x = -center.x * modelScale;
          proceduralModel.position.y = -center.y * modelScale;
          proceduralModel.position.z = -center.z * modelScale;
          proceduralModel.scale.set(modelScale, modelScale, modelScale);
          
          // Make sure model is facing camera
          proceduralModel.rotation.y = 0;
          
          // Ensure model is visible
          proceduralModel.visible = true;
          
          scene.add(proceduralModel);
          modelRef.current = proceduralModel;
          
          // Store hand meshes for animation
          const handMeshes = (proceduralModel as any).handMeshes || [];
          (proceduralModel as any).handMeshes = handMeshes;
          
          console.log('✅ Procedural model created successfully:', {
            position: proceduralModel.position,
            scale: proceduralModel.scale,
            visible: proceduralModel.visible,
            children: proceduralModel.children.length
          });
          
          // Force multiple renders to ensure visibility
          if (rendererRef.current && sceneRef.current && cameraRef.current) {
            // Render immediately
            rendererRef.current.render(sceneRef.current, cameraRef.current);
            console.log('✅ Initial render completed');
            
            renderTimeoutRef.current = setTimeout(() => {
              if (rendererRef.current && sceneRef.current && cameraRef.current) {
                rendererRef.current.render(sceneRef.current, cameraRef.current);
                console.log('✅ Second render completed');
              }
              renderTimeoutRef.current = null;
            }, 100);
          }
          
          setModelLoaded(true);
          setIsLoading(false);
          console.log('✅ Model loaded and ready');
        } catch (err) {
          console.error('❌ Error creating procedural model:', err);
          console.error('Error stack:', err instanceof Error ? err.stack : 'No stack');
          setError('Failed to create 3D model: ' + (err instanceof Error ? err.message : String(err)));
          setIsLoading(false);
        }
      } else {
        // Load GLB model (fallback)
        // Call the async load function
        loadModel().catch((err) => {
          console.error('Unhandled error in loadModel:', err);
          setError('Failed to load model');
          setIsLoading(false);
        });
      }

      // Setup orbit controls for web (optional interaction)
      // Note: OrbitControls setup moved to avoid syntax issues - can be added later if needed
      // if (Platform.OS === 'web' && typeof window !== 'undefined') {
      //   // OrbitControls setup would go here
      // }

      // Animation loop
      const animate = () => {
        const clock = clockRef.current;
        const delta = clock.getDelta();

        // Update animation mixer
        if (mixerRef.current) {
          mixerRef.current.update(delta);
        }

        // Update controls (web only)
        if (Platform.OS === 'web' && rendererRef.current) {
          const controls = (rendererRef.current as any).controls;
          if (controls && controls.update) {
            controls.update();
          }
        }

        // Fallback breathing animation if no mixer (preserve calculated scale)
        if (!mixerRef.current && modelRef.current && (animationState === 'idle' || animationState === 'thinking')) {
          const time = clock.getElapsedTime();
          const breathScale = 1 + Math.sin(time * 0.8) * 0.02;
          const baseScale = modelRef.current.scale.x;
          modelRef.current.scale.set(
            baseScale * breathScale,
            baseScale * breathScale,
            baseScale * breathScale
          );
        }

        // Friendly animations matching the reference image
        if (modelRef.current) {
          const time = clock.getElapsedTime();
          
          // Waving animation for hands (friendly gesture)
          const handMeshes = (modelRef.current as any).handMeshes;
          if (handMeshes && Array.isArray(handMeshes)) {
            handMeshes.forEach((hand: THREE.Mesh, index: number) => {
              // Create waving motion - alternate hands for natural wave
              const waveOffset = index * Math.PI; // Alternate phase for left/right hands
              const waveAmount = Math.sin(time * 1.5 + waveOffset) * 0.3;
              hand.rotation.z = waveAmount;
              hand.rotation.y = Math.sin(time * 1.2 + waveOffset) * 0.2;
            });
          }
          
          // Subtle floating/bobbing animation (friendly, alive feeling)
          if (animationState === 'idle' || animationState === 'listening' || animationState === 'thinking') {
            const baseY = modelRef.current.position.y;
            modelRef.current.position.y = baseY + Math.sin(time * 0.6) * 0.03;
            
            // Gentle side-to-side rotation (very subtle)
            if (!autoRotate) {
              modelRef.current.rotation.y = Math.sin(time * 0.25) * 0.05;
            }
          }
          
          // Slight forward lean when talking (engaged pose)
          if (animationState === 'talking') {
            modelRef.current.rotation.x = Math.sin(time * 0.7) * 0.03;
          }

          // Thinking animation - subtle nod/thinking gesture
          if (animationState === 'thinking') {
            modelRef.current.rotation.x = Math.sin(time * 0.5) * 0.05;
          }
        }

        // Render scene
        if (rendererRef.current && sceneRef.current && cameraRef.current) {
          // Ensure model is visible before rendering
          if (modelRef.current) {
            modelRef.current.visible = true;
          }
          rendererRef.current.render(sceneRef.current, cameraRef.current);
        }

        animationIdRef.current = requestAnimationFrame(animate);
      };

      animate();

      cleanup = () => {
        if (animationIdRef.current) {
          cancelAnimationFrame(animationIdRef.current);
          animationIdRef.current = null;
        }
        
        // Remove resize listener
        if (Platform.OS === 'web' && typeof window !== 'undefined' && handleResizeRef.current) {
          window.removeEventListener('resize', handleResizeRef.current);
        }
        
        if (Platform.OS === 'web' && rendererRef.current) {
          const controls = (rendererRef.current as any).controls;
          if (controls && controls.dispose) {
            controls.dispose();
          }
        }
        if (mixerRef.current && modelRef.current) {
          mixerRef.current.stopAllAction();
          try {
            mixerRef.current.uncacheRoot(modelRef.current);
          } catch (e) {
            // Ignore uncache errors
          }
        }
        if (modelRef.current && scene) {
          scene.remove(modelRef.current);
          modelRef.current.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              child.geometry.dispose();
              if (Array.isArray(child.material)) {
                child.material.forEach((mat: THREE.Material) => {
                  const m = mat as any;
                  if (m.map) m.map.dispose();
                  if (m.normalMap) m.normalMap.dispose();
                  if (m.roughnessMap) m.roughnessMap.dispose();
                  if (m.metalnessMap) m.metalnessMap.dispose();
                  m.dispose();
                });
              } else {
                const m = child.material as any;
                if (m.map) m.map.dispose();
                if (m.normalMap) m.normalMap.dispose();
                m.dispose();
              }
            }
          });
        }
        
        // Dispose lights
        if (scene) {
          if (rimLightRef.current) scene.remove(rimLightRef.current);
          if (keyLightRef.current) scene.remove(keyLightRef.current);
          if (ambientLightRef.current) scene.remove(ambientLightRef.current);
        }
        
        if (renderer) {
          renderer.dispose();
        }
        if (scene) {
          // Scene cleanup if needed
        }
      };
    } catch (err) {
      console.error('Error initializing 3D scene:', err);
      setError('Failed to initialize 3D viewer');
      setIsLoading(false);
      cleanup = () => {};
    }
    
    cleanupRef.current = cleanup || (() => {});
  };

  // Update animation state
  useEffect(() => {
    if (mixerRef.current && modelRef.current) {
      const root = mixerRef.current.getRoot();
      const clips = (root as any).animations || [];
      
      // Stop all actions
      mixerRef.current.stopAllAction();

      if (animationState === 'talking') {
        const talkingAnim = clips.find((anim: THREE.AnimationClip) => {
          const animName = (anim.name || '').toLowerCase();
          return animName.includes('talk') || animName.includes('speak');
        });
        if (talkingAnim && modelRef.current) {
          const action = (mixerRef.current as any).clipAction(talkingAnim, modelRef.current);
          action.setLoop(THREE.LoopRepeat);
          action.play();
        }
      } else {
        const idleAnim = clips.find((anim: THREE.AnimationClip) => {
          const animName = (anim.name || '').toLowerCase();
          return animName.includes('idle') || animName.includes('breath');
        });
        if (idleAnim && modelRef.current) {
          const action = (mixerRef.current as any).clipAction(idleAnim, modelRef.current);
          action.setLoop(THREE.LoopRepeat);
          action.play();
        }
      }
    }
  }, [animationState]);

  // Web fallback or no WebGL
  if (Platform.OS === 'web' && !isWebGLSupported) {
    return (
      <View style={styles.container}>
        <Card style={styles.fallbackContainer}>
          <Text style={styles.fallbackEmoji}>✨</Text>
          <Text style={[styles.fallbackText, { color: colors.textSecondary }]}>
            {t('holo.webglNotAvailable')}
          </Text>
        </Card>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <GLView
        style={styles.glView}
        onContextCreate={onContextCreate}
        msaaSamples={Platform.OS === 'ios' ? 4 : 0}
      />
      {error && (
        <View style={styles.loadingOverlay}>
          <View style={[styles.avatarPlaceholder, { backgroundColor: colors.glowTurquoise + '20' }]}>
            <Text style={styles.placeholderEmoji}>✨</Text>
          </View>
          <Text style={[styles.errorText, { color: colors.textSecondary, marginTop: spacing.sm }]}>
            {error}
          </Text>
          <Text style={[styles.errorText, { color: colors.textSecondary, marginTop: spacing.xs, fontSize: 10 }]}>
            Check console for details
          </Text>
        </View>
      )}
      {isLoading && !error && (
        <View style={styles.loadingOverlay}>
          <View style={[styles.loadingContainer, { backgroundColor: colors.glowTurquoise + '20' }]}>
            <ActivityIndicator size="large" color={colors.deepTurquoise} />
          </View>
          <Text style={[styles.label, { color: colors.textSecondary, marginTop: spacing.sm }]}>
            {t('uiComponents.loadingHolo', 'Loading Holo...')}
          </Text>
        </View>
      )}
      {!isLoading && !error && modelLoaded && (
        <View style={{ position: 'absolute', top: -1000, left: -1000, width: 1, height: 1 }}>
          {/* Hidden debug indicator - if you see this, model loaded but not visible */}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
    minWidth: 60,
    minHeight: 60,
  },
  glView: {
    width: '100%',
    height: '100%',
    borderRadius: 1000, // Very large to make it circular
    overflow: 'hidden',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
  },
  avatarPlaceholder: {
    width: 200,
    height: 200,
    borderRadius: 100,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  placeholderEmoji: {
    fontSize: 80,
  },
  label: {
    fontSize: 18,
    fontWeight: '500',
    marginTop: spacing.sm,
  },
  errorText: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  fallbackContainer: {
    padding: spacing.xl,
    alignItems: 'center',
  },
  fallbackEmoji: {
    fontSize: 48,
    marginBottom: spacing.md,
  },
  fallbackText: {
    fontSize: 14,
    textAlign: 'center',
  },
  loadingContainer: {
    width: 200,
    height: 200,
    borderRadius: 100,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
});
