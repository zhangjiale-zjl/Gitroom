use crate::repository::{diff_file_index, revision_file_diff, Result};
use git2::{DiffFile, FileMode, ObjectType, Odb, OdbObject, Repository};
use serde::Serialize;

const MAX_IMAGE_BYTES: usize = 8 * 1024 * 1024;
const MAX_IMAGE_PIXELS: u64 = 8 * 1024 * 1024;
const MAX_IMAGE_EDGE: u32 = 8192;
const PNG_SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";
const JPEG_SIGNATURE: &[u8] = b"\xff\xd8";
const LFS_SIGNATURE: &[u8] = b"version https://git-lfs.github.com/spec/v1";

#[derive(Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
enum Metadata {
    Missing,
    Unavailable {
        path: String,
        reason: &'static str,
    },
    Ready {
        path: String,
        mime: &'static str,
        size: usize,
    },
}

struct Preview<'odb> {
    metadata: Metadata,
    object: Option<OdbObject<'odb>>,
}

pub(crate) fn revision_preview(git: &Repository, revision: &str, path: &str) -> Result<Vec<u8>> {
    let diff = revision_file_diff(git, revision, path)?;
    let delta = diff_file_index(&diff, path)
        .and_then(|index| diff.get_delta(index))
        .ok_or("The file is not changed in this commit.")?;
    let odb = git.odb().map_err(|error| error.to_string())?;
    let sides = [
        preview(&odb, delta.old_file()),
        preview(&odb, delta.new_file()),
    ];
    let header = serde_json::to_vec(&[&sides[0].metadata, &sides[1].metadata])
        .map_err(|error| error.to_string())?;
    let header_len = u32::try_from(header.len())
        .map_err(|error| error.to_string())?
        .to_le_bytes();
    let payloads = sides
        .iter()
        .filter_map(|side| side.object.as_ref().map(OdbObject::data));
    let payload_len: usize = payloads.clone().map(<[u8]>::len).sum();
    // An LE header length precedes the JSON metadata and the raw image bytes in side order.
    let mut response = Vec::with_capacity(header_len.len() + header.len() + payload_len);
    response.extend_from_slice(&header_len);
    response.extend_from_slice(&header);
    for bytes in payloads {
        response.extend_from_slice(bytes);
    }
    Ok(response)
}

fn preview<'odb>(odb: &'odb Odb<'_>, file: DiffFile<'_>) -> Preview<'odb> {
    if file.id().is_zero() {
        return Preview {
            metadata: Metadata::Missing,
            object: None,
        };
    }
    let path = file
        .path()
        .map(|path| path.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default();
    match load_image(odb, file) {
        Ok((object, mime)) => Preview {
            metadata: Metadata::Ready {
                path,
                mime,
                size: object.data().len(),
            },
            object: Some(object),
        },
        Err(reason) => Preview {
            metadata: Metadata::Unavailable { path, reason },
            object: None,
        },
    }
}

fn load_image<'odb>(
    odb: &'odb Odb<'_>,
    file: DiffFile<'_>,
) -> std::result::Result<(OdbObject<'odb>, &'static str), &'static str> {
    const MISSING_OBJECT: &str = "Image data is unavailable in this repository.";
    if !matches!(
        file.mode(),
        FileMode::Blob | FileMode::BlobGroupWritable | FileMode::BlobExecutable
    ) {
        return Err("Only regular image files can be previewed.");
    }
    let (size, kind) = odb.read_header(file.id()).map_err(|_| MISSING_OBJECT)?;
    if kind != ObjectType::Blob {
        return Err(MISSING_OBJECT);
    }
    if size > MAX_IMAGE_BYTES {
        return Err("Image exceeds the 8 MiB preview limit.");
    }
    let object = odb.read(file.id()).map_err(|_| MISSING_OBJECT)?;
    let mime = image_type(object.data())?;
    Ok((object, mime))
}

fn image_type(bytes: &[u8]) -> std::result::Result<&'static str, &'static str> {
    if bytes.starts_with(LFS_SIGNATURE) {
        return Err("Git LFS pointer. Image data is outside this commit.");
    }
    let (mime, dimensions) = if bytes.starts_with(PNG_SIGNATURE) {
        ("image/png", png_dimensions(bytes))
    } else if bytes.starts_with(JPEG_SIGNATURE) {
        ("image/jpeg", jpeg_dimensions(bytes))
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        ("image/webp", webp_dimensions(bytes))
    } else {
        return Err("Image must be PNG, JPEG, or WebP.");
    };
    let (width, height) = dimensions
        .filter(|&(w, h)| w > 0 && h > 0)
        .ok_or("Invalid image header.")?;
    if width.max(height) > MAX_IMAGE_EDGE || u64::from(width) * u64::from(height) > MAX_IMAGE_PIXELS
    {
        return Err("Image exceeds the preview dimensions limit.");
    }
    Ok(mime)
}

fn png_dimensions(bytes: &[u8]) -> Option<(u32, u32)> {
    let header = bytes.get(8..33)?;
    if !header.starts_with(b"\x00\x00\x00\x0dIHDR") {
        return None;
    }
    let width = u32::from_be_bytes(header[8..12].try_into().ok()?);
    let height = u32::from_be_bytes(header[12..16].try_into().ok()?);
    Some((width, height))
}

fn jpeg_dimensions(bytes: &[u8]) -> Option<(u32, u32)> {
    let mut rest = bytes.get(JPEG_SIGNATURE.len()..)?;
    while let Some(marker_bytes) = rest.strip_prefix(&[0xff]) {
        let first_marker_byte = marker_bytes.iter().position(|&byte| byte != 0xff)?;
        let (&marker, segment) = marker_bytes.get(first_marker_byte..)?.split_first()?;
        match marker {
            0 | 0xd8 | 0xd9 | 0xda => return None,
            0x01 | 0xd0..=0xd7 => rest = segment,
            _ => {
                let len = usize::from(u16::from_be_bytes(segment.get(..2)?.try_into().ok()?));
                if len < 2 {
                    return None;
                }
                let (body, remaining) = segment.split_at_checked(len)?;
                if matches!(marker, 0xc0..=0xc3 | 0xc5..=0xc7 | 0xc9..=0xcb | 0xcd..=0xcf) {
                    let frame = body.get(2..8)?;
                    let height = u16::from_be_bytes(frame[1..3].try_into().ok()?);
                    let width = u16::from_be_bytes(frame[3..5].try_into().ok()?);
                    return Some((u32::from(width), u32::from(height)));
                }
                rest = remaining;
            }
        }
    }
    None
}

fn webp_dimensions(bytes: &[u8]) -> Option<(u32, u32)> {
    let len = usize::try_from(u32::from_le_bytes(bytes.get(4..8)?.try_into().ok()?)).ok()?;
    let container = bytes.get(..len.checked_add(8)?)?;
    let chunk_len =
        usize::try_from(u32::from_le_bytes(container.get(16..20)?.try_into().ok()?)).ok()?;
    let chunk = container.get(20..)?.get(..chunk_len)?;
    match container.get(12..16)? {
        b"VP8X" => {
            let &[a, b, c, d, e, f] = chunk.get(4..10)? else {
                return None;
            };
            Some((
                u32::from_le_bytes([a, b, c, 0]) + 1,
                u32::from_le_bytes([d, e, f, 0]) + 1,
            ))
        }
        b"VP8L" if chunk.first() == Some(&0x2f) => {
            let packed = u32::from_le_bytes(chunk.get(1..5)?.try_into().ok()?);
            Some(((packed & 0x3fff) + 1, ((packed >> 14) & 0x3fff) + 1))
        }
        b"VP8 " if chunk.get(3..6) == Some(&[0x9d, 0x01, 0x2a]) => {
            let width = u16::from_le_bytes(chunk.get(6..8)?.try_into().ok()?) & 0x3fff;
            let height = u16::from_le_bytes(chunk.get(8..10)?.try_into().ok()?) & 0x3fff;
            Some((u32::from(width), u32::from(height)))
        }
        _ => None,
    }
}

#[cfg(test)]
pub(crate) fn png_header(width: u32, height: u32) -> [u8; 33] {
    let mut bytes = [0; 33];
    bytes[..8].copy_from_slice(PNG_SIGNATURE);
    bytes[8..16].copy_from_slice(b"\x00\x00\x00\x0dIHDR");
    bytes[16..20].copy_from_slice(&width.to_be_bytes());
    bytes[20..24].copy_from_slice(&height.to_be_bytes());
    bytes
}

#[cfg(test)]
mod tests {
    use super::*;

    fn webp_header(chunk: &[u8; 4], payload: &[u8]) -> Vec<u8> {
        let mut bytes = b"RIFF".to_vec();
        let padded = payload.len().next_multiple_of(2);
        bytes.extend_from_slice(&(12u32 + padded as u32).to_le_bytes());
        bytes.extend_from_slice(b"WEBP");
        bytes.extend_from_slice(chunk);
        bytes.extend_from_slice(&(payload.len() as u32).to_le_bytes());
        bytes.extend_from_slice(payload);
        bytes.resize(20 + padded, 0);
        bytes
    }

    #[test]
    fn raster_headers_validate_dimensions_before_transfer() {
        assert_eq!(image_type(&png_header(4096, 2048)), Ok("image/png"));
        assert!(image_type(&png_header(4096, 2049))
            .unwrap_err()
            .contains("dimensions"));
        assert!(image_type(&png_header(MAX_IMAGE_EDGE + 1, 1))
            .unwrap_err()
            .contains("dimensions"));
        assert_eq!(
            image_type(&png_header(0, 2048)),
            Err("Invalid image header.")
        );
        assert_eq!(image_type(PNG_SIGNATURE), Err("Invalid image header."));
        assert!(image_type(LFS_SIGNATURE).unwrap_err().contains("Git LFS"));
        assert!(image_type(b"<svg></svg>").is_err());

        let jpeg = b"\xff\xd8\xff\xe0\x00\x04ab\xff\xff\xc2\x00\x08\x08\x00\x03\x00\x02\x01";
        assert_eq!(jpeg_dimensions(jpeg), Some((2, 3)));
        assert_eq!(image_type(jpeg), Ok("image/jpeg"));
        for end in JPEG_SIGNATURE.len()..jpeg.len() {
            assert_eq!(jpeg_dimensions(&jpeg[..end]), None);
        }
        assert!(image_type(b"\xff\xd8\xff\xe0\x00\x01").is_err());
    }

    #[test]
    fn webp_validates_all_canvas_headers_and_container_lengths() {
        let extended = webp_header(b"VP8X", &[0, 0, 0, 0, 2, 0, 0, 3, 0, 0]);
        let lossless = webp_header(b"VP8L", &[0x2f, 2, 0xc0, 0, 0]);
        let lossy = webp_header(b"VP8 ", &[0x70, 0, 0, 0x9d, 0x01, 0x2a, 3, 0, 4, 0]);
        for header in [extended, lossless, lossy] {
            assert_eq!(webp_dimensions(&header), Some((3, 4)));
            assert_eq!(image_type(&header), Ok("image/webp"));
            assert!(image_type(&header[..header.len() - 1]).is_err());
            let mut invalid_size = header;
            invalid_size[16..20].copy_from_slice(&u32::MAX.to_le_bytes());
            assert!(image_type(&invalid_size).is_err());
        }
    }
}
