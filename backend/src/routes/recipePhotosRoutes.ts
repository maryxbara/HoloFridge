/**
 * Recipe Photos Routes
 * Serves local Pexels food photography for recipes
 */

import { Router, Request, Response } from 'express';
import * as path from 'path';
import * as fs from 'fs';
import {
  getRecipePhoto,
  getPhotoPath,
  getAllPhotos,
  getPhotoCount,
  hasPhotos,
  getRandomPhoto,
} from '../services/localRecipePhotosService.js';

const router = Router();

/**
 * GET /api/recipe-photos/count
 * Get total number of available photos
 */
router.get('/count', (req: Request, res: Response) => {
  try {
    const count = getPhotoCount();
    res.json({
      success: true,
      count,
      hasPhotos: count > 0,
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/recipe-photos/match
 * Get best matching photo for a recipe
 * Query params: title, mealType, cuisine
 */
router.get('/match', (req: Request, res: Response) => {
  try {
    const { title, mealType, cuisine } = req.query;
    
    if (!title) {
      return res.status(400).json({
        success: false,
        error: 'Title is required',
      });
    }

    const photo = getRecipePhoto(
      title as string,
      mealType as string | undefined,
      cuisine as string | undefined
    );

    if (!photo) {
      return res.status(404).json({
        success: false,
        error: 'No matching photo found',
      });
    }

    // Return photo URL
    const protocol = req.protocol;
    const host = req.get('host');
    const baseUrl = `${protocol}://${host}`;
    
    res.json({
      success: true,
      photo: {
        filename: photo,
        url: `${baseUrl}/api/recipe-photos/${encodeURIComponent(photo)}`,
        attribution: {
          source: 'Pexels',
          license: 'Pexels License',
          licenseUrl: 'https://www.pexels.com/license/',
        },
      },
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/recipe-photos/random
 * Get a random luxury food photo
 */
router.get('/random', (req: Request, res: Response) => {
  try {
    const photo = getRandomPhoto();

    if (!photo) {
      return res.status(404).json({
        success: false,
        error: 'No photos available',
      });
    }

    const protocol = req.protocol;
    const host = req.get('host');
    const baseUrl = `${protocol}://${host}`;
    
    res.json({
      success: true,
      photo: {
        filename: photo,
        url: `${baseUrl}/api/recipe-photos/${encodeURIComponent(photo)}`,
        attribution: {
          source: 'Pexels',
          license: 'Pexels License',
          licenseUrl: 'https://www.pexels.com/license/',
        },
      },
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/recipe-photos/:filename
 * Serve a specific photo file
 */
router.get('/:filename', (req: Request, res: Response) => {
  try {
    const { filename } = req.params;
    const decodedFilename = decodeURIComponent(filename);
    
    const filePath = getPhotoPath(decodedFilename);
    
    if (!filePath) {
      return res.status(404).json({
        success: false,
        error: 'Photo not found',
      });
    }

    // Set cache headers for performance
    res.set({
      'Cache-Control': 'public, max-age=31536000', // 1 year
      'Content-Type': getContentType(filePath),
    });

    // Stream the file
    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * Get content type from file extension
 */
function getContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    default:
      return 'application/octet-stream';
  }
}

export default router;
