// Dibuja el ícono de la app (el mismo diseño que frontend/icon.svg) en un PNG de 1024 px.
//   swift scripts/make-icon.swift salida.png
import AppKit

let out = CommandLine.arguments.dropFirst().first ?? "icon-1024.png"
let size = 1024

guard let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
                          space: CGColorSpaceCreateDeviceRGB(),
                          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { exit(1) }
// Coordenadas como en SVG (origen arriba a la izquierda)
ctx.translateBy(x: 0, y: CGFloat(size))
ctx.scaleBy(x: 1, y: -1)

// Margen estilo macOS (el ícono ocupa ~80% del lienzo)
let inset = CGFloat(size) * 0.1
let box = CGRect(x: inset, y: inset, width: CGFloat(size) - 2 * inset, height: CGFloat(size) - 2 * inset)
let k = box.width / 64
func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: box.minX + x * k, y: box.minY + y * k) }
func rgb(_ hex: UInt32) -> CGColor {
    CGColor(red: CGFloat((hex >> 16) & 0xff) / 255, green: CGFloat((hex >> 8) & 0xff) / 255, blue: CGFloat(hex & 0xff) / 255, alpha: 1)
}

// Fondo con degradado
let bg = CGPath(roundedRect: box, cornerWidth: 14 * k, cornerHeight: 14 * k, transform: nil)
ctx.saveGState()
ctx.addPath(bg)
ctx.clip()
let grad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: [rgb(0x14a394), rgb(0x0b6560)] as CFArray, locations: [0, 1])!
ctx.drawLinearGradient(grad, start: CGPoint(x: box.midX, y: box.minY), end: CGPoint(x: box.midX, y: box.maxY), options: [])
ctx.restoreGState()

// Caja isométrica
ctx.setLineJoin(.round)
ctx.setLineCap(.round)
ctx.setStrokeColor(rgb(0xffffff))
ctx.setLineWidth(3.6 * k)
ctx.move(to: p(10, 22)); ctx.addLine(to: p(27, 13.5)); ctx.addLine(to: p(44, 22)); ctx.addLine(to: p(44, 39))
ctx.addLine(to: p(27, 47.5)); ctx.addLine(to: p(10, 39)); ctx.closePath()
ctx.move(to: p(10, 22)); ctx.addLine(to: p(27, 30.5)); ctx.addLine(to: p(44, 22))
ctx.move(to: p(27, 30.5)); ctx.addLine(to: p(27, 47.5))
ctx.strokePath()

// Insignia con palomita: «bien abastecido»
let c = p(46, 46), r = 12.5 * k
ctx.setFillColor(rgb(0xffffff))
ctx.setStrokeColor(rgb(0x0c6e68))
ctx.setLineWidth(3 * k)
ctx.addEllipse(in: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r))
ctx.drawPath(using: .fillStroke)
ctx.setStrokeColor(rgb(0x0b6560))
ctx.setLineWidth(3.6 * k)
ctx.move(to: p(40.5, 46.3)); ctx.addLine(to: p(44.3, 50.1)); ctx.addLine(to: p(51.7, 42.3))
ctx.strokePath()

guard let img = ctx.makeImage(),
      let data = NSBitmapImageRep(cgImage: img).representation(using: .png, properties: [:]) else { exit(1) }
try! data.write(to: URL(fileURLWithPath: out))
print("Ícono: \(out)")
