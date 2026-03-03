#!/usr/bin/env python3
"""Generate Cadence bars logo app icon at all required sizes."""
from PIL import Image, ImageDraw
import os, math

ICON_DIR = "/Users/nadim/Projects/Cadence_v0.5.2/src-tauri/icons"
ICONSET  = os.path.join(ICON_DIR, "cadence.iconset")

def make_icon(size):
    """Render the bars logo at the given pixel size."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    # Scale factor relative to 72px viewBox
    s = size / 72.0
    
    # Rounded rect background
    r = 16 * s  # corner radius
    # Draw background with rounded corners
    bg_color = (13, 10, 20, 255)  # #0d0a14
    
    # Use rounded_rectangle (Pillow 8.2+)
    draw.rounded_rectangle([0, 0, size-1, size-1], radius=int(r), fill=bg_color)
    
    # Subtle border
    draw.rounded_rectangle([0, 0, size-1, size-1], radius=int(r), outline=(255, 255, 255, 20), width=max(1, int(s * 0.7)))
    
    # Bar definitions from SVG: x, y, width, height, opacity
    bars = [
        (16, 24, 7, 24, 0.9),
        (27, 30, 7, 14, 0.6),
        (38, 18, 7, 32, 1.0),
        (49, 26, 7, 20, 0.75),
    ]
    
    # Gradient colors for bars
    # #ff6b35 → #c850b4 → #783cdc
    grad_colors = [
        (255, 107, 53),   # #ff6b35
        (200, 80, 180),   # #c850b4
        (120, 60, 220),   # #783cdc
    ]
    
    for bx, by, bw, bh, opacity in bars:
        sx = int(bx * s)
        sy = int(by * s)
        sw = max(2, int(bw * s))
        sh = max(2, int(bh * s))
        sr = max(1, int(3.5 * s))  # rx=3.5
        
        # Gradient fill for each bar (top to bottom following the diagonal gradient)
        for py in range(sh):
            t = py / max(sh - 1, 1)
            # Interpolate through the 3 gradient stops
            if t < 0.5:
                t2 = t * 2
                cr = int(grad_colors[0][0] * (1-t2) + grad_colors[1][0] * t2)
                cg = int(grad_colors[0][1] * (1-t2) + grad_colors[1][1] * t2)
                cb = int(grad_colors[0][2] * (1-t2) + grad_colors[1][2] * t2)
            else:
                t2 = (t - 0.5) * 2
                cr = int(grad_colors[1][0] * (1-t2) + grad_colors[2][0] * t2)
                cg = int(grad_colors[1][1] * (1-t2) + grad_colors[2][1] * t2)
                cb = int(grad_colors[1][2] * (1-t2) + grad_colors[2][2] * t2)
            
            a = int(255 * opacity)
            draw.rectangle([sx, sy + py, sx + sw - 1, sy + py], fill=(cr, cg, cb, a))
        
        # Round the bar corners by masking
        # Create a mask for rounded rect
        mask = Image.new("L", (sw, sh), 0)
        md = ImageDraw.Draw(mask)
        md.rounded_rectangle([0, 0, sw-1, sh-1], radius=sr, fill=255)
        
        # Extract the bar region, apply mask
        bar_region = img.crop((sx, sy, sx + sw, sy + sh))
        bg_region = Image.new("RGBA", (sw, sh), bg_color)
        result = Image.composite(bar_region, bg_region, mask)
        img.paste(result, (sx, sy))
    
    return img

# Generate master at 1024
master = make_icon(1024)

# macOS iconset sizes
iconset_sizes = {
    "icon_16x16.png": 16,
    "icon_16x16@2x.png": 32,
    "icon_32x32.png": 32,
    "icon_32x32@2x.png": 64,
    "icon_128x128.png": 128,
    "icon_128x128@2x.png": 256,
    "icon_256x256.png": 256,
    "icon_256x256@2x.png": 512,
    "icon_512x512.png": 512,
    "icon_512x512@2x.png": 1024,
}

os.makedirs(ICONSET, exist_ok=True)

for name, sz in iconset_sizes.items():
    resized = master.resize((sz, sz), Image.LANCZOS)
    resized.save(os.path.join(ICONSET, name))
    print(f"  {name} ({sz}x{sz})")

# Tauri icon files
master.save(os.path.join(ICON_DIR, "icon.png"))
print("  icon.png (1024x1024)")

# 32x32 and 128x128 variants
master.resize((32, 32), Image.LANCZOS).save(os.path.join(ICON_DIR, "32x32.png"))
master.resize((128, 128), Image.LANCZOS).save(os.path.join(ICON_DIR, "128x128.png"))
master.resize((256, 256), Image.LANCZOS).save(os.path.join(ICON_DIR, "128x128@2x.png"))
print("  32x32.png, 128x128.png, 128x128@2x.png")

# Windows Square logos
win_sizes = {
    "Square30x30Logo.png": 30,
    "Square44x44Logo.png": 44,
    "Square71x71Logo.png": 71,
    "Square89x89Logo.png": 89,
    "Square107x107Logo.png": 107,
    "Square142x142Logo.png": 142,
    "Square150x150Logo.png": 150,
    "Square284x284Logo.png": 284,
    "Square310x310Logo.png": 310,
    "StoreLogo.png": 50,
}
for name, sz in win_sizes.items():
    master.resize((sz, sz), Image.LANCZOS).save(os.path.join(ICON_DIR, name))
    print(f"  {name} ({sz}x{sz})")

# Generate .icns using iconutil
import subprocess
result = subprocess.run(
    ["iconutil", "-c", "icns", ICONSET, "-o", os.path.join(ICON_DIR, "icon.icns")],
    capture_output=True, text=True
)
if result.returncode == 0:
    print("  icon.icns generated successfully")
else:
    print(f"  icns error: {result.stderr}")

# Generate .ico (multi-size)
ico_sizes = [16, 32, 48, 64, 128, 256]
ico_images = [master.resize((sz, sz), Image.LANCZOS) for sz in ico_sizes]
ico_images[0].save(os.path.join(ICON_DIR, "icon.ico"), format="ICO", sizes=[(sz, sz) for sz in ico_sizes])
print("  icon.ico generated")

# Tray icon — 22pt @2x = 44px, white bars on TRANSPARENT bg (macOS template)
def make_tray(size):
    """Render bars as white on transparent for macOS template tray icon."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    s = size / 72.0

    # Same bar geometry as the splash SVG logo
    bars = [
        (16, 24, 7, 24, 0.9),
        (27, 30, 7, 14, 0.6),
        (38, 18, 7, 32, 1.0),
        (49, 26, 7, 20, 0.75),
    ]

    for bx, by, bw, bh, opacity in bars:
        sx = int(bx * s)
        sy = int(by * s)
        sw = max(2, int(bw * s))
        sh = max(2, int(bh * s))
        sr = max(1, int(3.5 * s))

        # White bar with opacity (template icon — macOS reads alpha only)
        bar = Image.new("RGBA", (sw, sh), (0, 0, 0, 0))
        bar_draw = ImageDraw.Draw(bar)
        a = int(255 * opacity)
        bar_draw.rounded_rectangle([0, 0, sw-1, sh-1], radius=sr, fill=(255, 255, 255, a))
        img.paste(bar, (sx, sy), bar)

    return img

tray = make_tray(44)
tray.save(os.path.join(ICON_DIR, "tray.png"))
print("  tray.png (44x44, template)")

print("\nAll icons generated!")
