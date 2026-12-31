// Finds the family's photos from national parks in the Photos library and puts copies in the album folder.
// The copies hold no place, date or camera details. This program has no network code and never changes the library.
import AppKit
import CryptoKit
import ImageIO
import Photos
import UniformTypeIdentifiers

struct Stop: Error, CustomStringConvertible { let description: String }
func tell(_ words: String) { print(words); fflush(stdout) }

// MARK: Parks

typealias Point = (x: Double, y: Double)
struct Park { let id: String; let rings: [[Point]]; let w, e, s, n: Double }

func loadParks(_ file: URL) throws -> [Park] {
    guard let json = try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? [String: Any], let outlines = json["outlines"] as? [String: [String: Any]] else { throw Stop(description: "The park outlines could not be read.") }
    return try outlines.map { id, shape in
        guard let polygons = (shape["coordinates"] as? [[[[Double]]]]) ?? (shape["coordinates"] as? [[[Double]]]).map({ [$0] }) else { throw Stop(description: "The outline of \(id) could not be read.") }
        let rings = polygons.flatMap { $0 }.map { $0.map { (x: $0[0], y: $0[1]) } }, all = rings.flatMap { $0 }
        return Park(id: id, rings: rings, w: all.map(\.x).min()!, e: all.map(\.x).max()!, s: all.map(\.y).min()!, n: all.map(\.y).max()!)
    }
}
func inside(_ p: Point, _ park: Park) -> Bool {
    guard p.x >= park.w, p.x <= park.e, p.y >= park.s, p.y <= park.n else { return false }
    var hit = false
    for ring in park.rings {
        var j = ring.count - 1
        for i in ring.indices {
            let a = ring[i], b = ring[j]
            if (a.y > p.y) != (b.y > p.y), p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x { hit.toggle() }
            j = i
        }
    }
    return hit
}
/// How far outside a park still counts, for a visitor centre or a campground by the gate.
let nearby = 5.0
/// Kilometres to the nearest edge. Close enough for short distances.
func away(_ p: Point, _ park: Park) -> Double {
    let kx = 111.32 * cos(p.y * .pi / 180), ky = 110.57
    guard p.x >= park.w - nearby / kx, p.x <= park.e + nearby / kx, p.y >= park.s - nearby / ky, p.y <= park.n + nearby / ky else { return .infinity }
    var best = Double.infinity
    for ring in park.rings {
        for i in ring.indices.dropFirst() {
            let ax = (ring[i - 1].x - p.x) * kx, ay = (ring[i - 1].y - p.y) * ky, bx = (ring[i].x - p.x) * kx, by = (ring[i].y - p.y) * ky
            let dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l == 0 ? 0 : max(0, min(1, -(ax * dx + ay * dy) / l))
            best = min(best, hypot(ax + t * dx, ay + t * dy))
        }
    }
    return best
}
func match(_ p: Point, _ parks: [Park]) -> (id: String, inside: Bool)? {
    if let park = parks.first(where: { inside(p, $0) }) { return (park.id, true) }
    guard let near = parks.map({ ($0.id, away(p, $0)) }).min(by: { $0.1 < $1.1 }), near.1 <= nearby else { return nil }
    return (near.0, false)
}

// MARK: Copies

/// The largest side of each copy. The names match PICTURE_SIZES in the website.
let sizes: [(name: String, side: Int, quality: Double)] = [("large", 2048, 0.8), ("small", 1000, 0.76), ("tiny", 360, 0.7)]

/// A fresh picture, upright and in the colours every browser knows. Only its dots are carried over.
func redraw(_ image: CGImage, side: Int) -> CGImage? {
    let scale = min(1, Double(side) / Double(max(image.width, image.height)))
    let w = max(1, Int((Double(image.width) * scale).rounded())), h = max(1, Int((Double(image.height) * scale).rounded()))
    guard let space = CGColorSpace(name: CGColorSpace.sRGB), let context = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
    context.setFillColor(CGColor(gray: 1, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: w, height: h))
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
    return context.makeImage()
}
/// Drops every part of a JPEG that can hold details about the photo, whoever put it there.
func bare(_ jpeg: Data) -> Data? {
    let bytes = [UInt8](jpeg)
    guard bytes.count > 4, bytes[0] == 0xFF, bytes[1] == 0xD8 else { return nil }
    var out: [UInt8] = [0xFF, 0xD8], i = 2
    while i + 3 < bytes.count {
        guard bytes[i] == 0xFF else { return nil }
        let kind = bytes[i + 1]
        if kind == 0xDA { return Data(out + bytes[i...]) }
        let end = i + 2 + Int(bytes[i + 2]) << 8 + Int(bytes[i + 3])
        guard end <= bytes.count else { return nil }
        let details = (0xE1...0xEF).contains(kind) && kind != 0xEE || kind == 0xFE
        if !details { out += bytes[i..<end] }
        i = end
    }
    return nil
}
func encode(_ image: CGImage, _ quality: Double) -> Data? {
    let data = NSMutableData()
    guard let out = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
    CGImageDestinationAddImage(out, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
    return CGImageDestinationFinalize(out) ? bare(data as Data) : nil
}
func write(_ data: Data, to file: URL) throws {
    let beside = file.appendingPathExtension("tmp")
    try? FileManager.default.removeItem(at: beside)
    guard FileManager.default.createFile(atPath: beside.path, contents: data, attributes: [.posixPermissions: 0o600]) else { throw Stop(description: "The album folder could not be written to.") }
    guard rename(beside.path, file.path) == 0 else { throw Stop(description: "The album folder could not be written to.") }
}

func stamp(_ format: String, _ zone: TimeZone) -> DateFormatter {
    let form = DateFormatter()
    form.locale = Locale(identifier: "en_US_POSIX"); form.calendar = Calendar(identifier: .gregorian); form.timeZone = zone; form.dateFormat = format
    return form
}
let utc = TimeZone(identifier: "UTC")!
/// The time on the clock where the photo was taken. A date that was corrected in Photos wins over the camera's.
func localTime(_ properties: [CFString: Any], _ created: Date) -> String {
    let exif = properties[kCGImagePropertyExifDictionary] as? [CFString: Any]
    if let text = exif?[kCGImagePropertyExifDateTimeOriginal] as? String, let taken = stamp("yyyy:MM:dd HH:mm:ss", utc).date(from: text), abs(taken.timeIntervalSince(created)) < 26 * 3600 {
        return stamp("yyyy-MM-dd'T'HH:mm:ss", utc).string(from: taken)
    }
    return stamp("yyyy-MM-dd'T'HH:mm:ss", .current).string(from: created)
}
struct Entry: Codable { let id: String; let park_id: String?; let taken_at: String; let width: Int; let height: Int; var favorite: Bool }
struct Album: Codable { var photos: [Entry] }

func copy(_ data: Data, id: String, park: String, created: Date, favorite: Bool, into album: URL) throws -> Entry {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
          let full = CGImageSourceCreateThumbnailAtIndex(source, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: sizes[0].side] as CFDictionary)
    else { throw Stop(description: "This photo could not be opened.") }
    let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any] ?? [:]
    var kept = full
    for size in sizes {
        guard let drawn = redraw(size.name == "large" ? full : kept, side: size.side), let jpeg = encode(drawn, size.quality) else { throw Stop(description: "A copy could not be made.") }
        if size.name == "large" { kept = drawn }
        try write(jpeg, to: album.appendingPathComponent("\(id)-\(size.name).jpg"))
    }
    return Entry(id: id, park_id: park, taken_at: localTime(properties, created), width: kept.width, height: kept.height, favorite: favorite)
}

// MARK: The library

func run(outlines: URL, album: URL, countOnly: Bool) throws {
    let parks = try loadParks(outlines), files = FileManager.default
    let read = { (name: String) in try? Data(contentsOf: album.appendingPathComponent(name)) }
    var known: [String: Entry] = [:]
    // A list that cannot be read stops everything, so nothing is lost or suggested again by mistake.
    if let data = read("photos.json") { for entry in try JSONDecoder().decode(Album.self, from: data).photos { known[entry.id] = entry } }
    let leftOut = { () throws -> Set<String> in try read("left-out.json").map { Set(try JSONDecoder().decode([String].self, from: $0)) } ?? [] }
    let gone = try leftOut()

    var found: [(asset: PHAsset, park: String, inside: Bool, day: Date)] = [], videos = 0
    var places: [String: (id: String, inside: Bool)?] = [:]
    PHAsset.fetchAssets(with: nil).enumerateObjects { asset, _, _ in
        guard !asset.mediaSubtypes.contains(.photoScreenshot), let created = asset.creationDate, let c = asset.location?.coordinate, CLLocationCoordinate2DIsValid(c), c.latitude != 0 || c.longitude != 0 else { return }
        let key = String(format: "%.4f,%.4f", c.latitude, c.longitude)
        let place = places[key] ?? match((c.longitude, c.latitude), parks)
        places[key] = .some(place)
        guard let place else { return }
        if asset.mediaType == .image { found.append((asset, place.id, place.inside, created)) } else if place.inside { videos += 1 }
    }
    // Close to a park counts only around a day the family was inside it. Otherwise it is just a town nearby.
    let days = Dictionary(grouping: found.filter(\.inside), by: \.park).mapValues { $0.map(\.day) }
    let chosen = found.filter { photo in photo.inside || days[photo.park]?.contains { abs($0.timeIntervalSince(photo.day)) < 2 * 86_400 } == true }

    let named = chosen.map { (photo: $0, id: SHA256.hash(data: Data($0.asset.localIdentifier.utf8)).map { String(format: "%02x", $0) }.joined().prefix(24).description) }.filter { !gone.contains($0.id) }
    let isHere = { (id: String) in sizes.allSatisfy { files.fileExists(atPath: album.appendingPathComponent("\(id)-\($0.name).jpg").path) } }
    let new = named.filter { known[$0.id] == nil || !isHere($0.id) }
    tell("\(named.count) photos from \(Set(named.map(\.photo.park)).count) parks. \(new.count) are new. \(videos) videos were skipped.")
    if countOnly { return }

    try files.createDirectory(at: album, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    for (photo, id) in named { known[id]?.favorite = photo.asset.isFavorite }
    let lock = NSLock()
    var done = 0, failed = 0, trouble: Error?
    let save = {
        let left = try leftOut()
        for id in left where known.removeValue(forKey: id) != nil { for size in sizes { try? files.removeItem(at: album.appendingPathComponent("\(id)-\(size.name).jpg")) } }
        let form = JSONEncoder(); form.outputFormatting = [.sortedKeys]
        try write(form.encode(Album(photos: known.values.sorted { ($0.taken_at, $0.id) < ($1.taken_at, $1.id) })), to: album.appendingPathComponent("photos.json"))
    }
    let queue = OperationQueue()
    queue.maxConcurrentOperationCount = 4
    for (photo, id) in new {
        queue.addOperation { autoreleasepool {
            lock.lock(); let stopped = trouble != nil; lock.unlock()
            if stopped { return }
            let options = PHImageRequestOptions()
            options.isSynchronous = true; options.isNetworkAccessAllowed = true; options.deliveryMode = .highQualityFormat; options.version = .current
            var data: Data?
            // Photos fetches the original from the owner's own iCloud if this Mac only keeps a small one.
            PHImageManager.default().requestImageDataAndOrientation(for: photo.asset, options: options) { bytes, _, _, _ in data = bytes }
            let entry = data.flatMap { try? copy($0, id: id, park: photo.park, created: photo.day, favorite: photo.asset.isFavorite, into: album) }
            lock.lock(); defer { lock.unlock() }
            if let entry { known[id] = entry; done += 1 } else { failed += 1 }
            if (done + failed) % 25 == 0 {
                tell("\(done + failed) of \(new.count)")
                do { try save() } catch { trouble = error }
            }
        } }
    }
    queue.waitUntilAllOperationsAreFinished()
    if let trouble { throw trouble }
    try save()
    tell("\(done) photos copied.\(failed > 0 ? " \(failed) could not be copied. The next run tries them again." : "") Open the album on the site to look through them.")
}

// MARK: Start

func option(_ name: String) -> String? { CommandLine.arguments.firstIndex(of: name).flatMap { CommandLine.arguments.indices.contains($0 + 1) ? CommandLine.arguments[$0 + 1] : nil } }
setvbuf(stdout, nil, _IOLBF, 0)

// For the tests: copies one picture file the way a photo from the library is copied.
if let file = option("--copy"), let album = option("--album") {
    let entry = try copy(Data(contentsOf: URL(fileURLWithPath: file)), id: String(repeating: "0", count: 24), park: "test", created: stamp("yyyy-MM-dd'T'HH:mm:ssZ", utc).date(from: option("--created") ?? "2025-02-15T18:00:00+0000")!, favorite: false, into: URL(fileURLWithPath: album))
    print(String(decoding: try JSONEncoder().encode(entry), as: UTF8.self))
    exit(0)
}
if let places = option("--match"), let outlines = option("--outlines") {
    let parks = try loadParks(URL(fileURLWithPath: outlines))
    for place in places.split(separator: ";") { let p = place.split(separator: ",").compactMap { Double($0) }; print(match((p[0], p[1]), parks).map { "\($0.id) \($0.inside ? "inside" : "near")" } ?? "none") }
    exit(0)
}
guard let outlines = option("--outlines"), let album = option("--album") else { print("Start this with: npm run photos"); exit(2) }
let app = NSApplication.shared
app.setActivationPolicy(PHPhotoLibrary.authorizationStatus(for: .readWrite) == .notDetermined ? .regular : .accessory)
DispatchQueue.main.async {
    if app.activationPolicy() == .regular { app.activate() }
    PHPhotoLibrary.requestAuthorization(for: .readWrite) { status in
        guard status == .authorized || status == .limited else {
            tell("Photos did not give permission. Allow it in System Settings, Privacy & Security, Photos.")
            exit(1)
        }
        if status == .limited { tell("Only the photos you chose can be seen.") }
        DispatchQueue.global(qos: .utility).async {
            do { try run(outlines: URL(fileURLWithPath: outlines), album: URL(fileURLWithPath: album), countOnly: CommandLine.arguments.contains("--count")); exit(0) } catch { tell("Stopped: \(error)"); exit(1) }
        }
    }
}
app.run()
