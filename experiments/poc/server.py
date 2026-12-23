import tempfile
from pathlib import Path
from mcp.server.mcpserver import Image
import subprocess
from mcp.server.mcpserver import MCPServer

mcp = MCPServer("PhotoBridge")

@mcp.tool()
def photoshop_document_info() -> str:
    """Read the name and dimensions of the active Photoshop document."""

    script = '''
    tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app"
        set docName to name of current document
        set docWidth to width of current document
        set docHeight to height of current document
        return {docName, docWidth, docHeight}
    end tell
    '''

    result = subprocess.run(
        ["/usr/bin/osascript", "-e", script],
        capture_output=True,
        text=True,
        timeout=30
    )

    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip())

    return result.stdout.strip()



@mcp.tool()
def photoshop_create_test_layer() -> str:
    """Create an empty PhotoBridge Test layer in DSC02703.psd."""

    script = """
    tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app"
        if name of current document is not "DSC02703.psd" then
            error "Unexpected active document"
        end if
        tell current document
            if exists art layer "PhotoBridge Test" then
                return "PhotoBridge Test layer already exists"
            end if
            set testLayer to make new art layer with properties {name:"PhotoBridge Test"}
            return name of testLayer
        end tell
    end tell
    """

    result = subprocess.run(
        ["/usr/bin/osascript", "-e", script],
        capture_output=True,
        text=True,
        timeout=30
    )

    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip())

    return result.stdout.strip()



@mcp.tool()
def photoshop_get_preview() -> Image:
    """Return a JPEG preview of the active Photoshop document."""

    with tempfile.TemporaryDirectory(prefix="photobridge-") as folder:
        preview = Path(folder) / "preview.jpg"

        script = """
        on run argv
            set outputFile to POSIX file (item 1 of argv)
            tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app"
                if name of current document is not "DSC02705.psd" then
                    error "Unexpected active document"
                end if
                save current document in outputFile as JPEG with options {class:JPEG save options, quality:10} appending lowercase extension with copying
            end tell
        end run
        """

        result = subprocess.run(
            ["/usr/bin/osascript", "-e", script, str(preview)],
            capture_output=True,
            text=True,
            timeout=60
        )

        if result.returncode != 0:
            raise RuntimeError(result.stderr.strip())

        subprocess.run(
            ["/usr/bin/sips", "-Z", "1600", str(preview)],
            capture_output=True,
            text=True,
            check=True,
            timeout=30
        )

        return Image(data=preview.read_bytes(), format="jpeg")



@mcp.tool()
def photoshop_rotate_180() -> str:
    """Rotate the DSC02705.psd canvas by 180 degrees."""

    script = """
    tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app"
        if name of current document is not "DSC02705.psd" then
            error "Unexpected active document"
        end if

        rotate canvas current document angle 180

        return "Canvas rotated 180 degrees"
    end tell
    """

    result = subprocess.run(
        ["/usr/bin/osascript", "-e", script],
        capture_output=True,
        text=True,
        timeout=60
    )

    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip())

    return result.stdout.strip()



@mcp.tool()
def photoshop_straighten(angle: float) -> str:
    """Rotate DSC02705.psd by a small angle in degrees.
    Positive angles are clockwise; negative angles are counterclockwise.
    """

    if not -10 <= angle <= 10:
        raise ValueError("Angle must be between -10 and 10 degrees")

    script = f"""
    tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app"
        if name of current document is not "DSC02705.psd" then
            error "Unexpected active document"
        end if

        rotate canvas current document angle {angle}

        return "Canvas rotated {angle} degrees"
    end tell
    """

    result = subprocess.run(
        ["/usr/bin/osascript", "-e", script],
        capture_output=True,
        text=True,
        timeout=60
    )

    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip())

    return result.stdout.strip()



@mcp.tool()
def photoshop_crop(left: float, top: float,
                   right: float, bottom: float) -> str:
    """Crop DSC02705.psd using normalized canvas coordinates.
    All coordinates range from 0 to 1.
    Origin is the upper-left corner.
    """

    if not (0 <= left < right <= 1 and
            0 <= top < bottom <= 1):
        raise ValueError("Invalid crop boundaries")

    if right - left < 0.5 or bottom - top < 0.5:
        raise ValueError("Crop would remove too much of the canvas")

    script = f"""
    tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app"
        if name of current document is not "DSC02705.psd" then
            error "Unexpected active document"
        end if

        set docWidth to width of current document
        set docHeight to height of current document

        set x1 to round (docWidth * {left})
        set y1 to round (docHeight * {top})
        set x2 to round (docWidth * {right})
        set y2 to round (docHeight * {bottom})

        crop current document bounds {{x1, y1, x2, y2}}

        return "Crop completed"
    end tell
    """

    result = subprocess.run(
        ["/usr/bin/osascript", "-e", script],
        capture_output=True,
        text=True,
        timeout=60
    )

    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip())

    return result.stdout.strip()



@mcp.tool()
def photoshop_set_curves(
    shadows: int,
    midtones: int,
    highlights: int
) -> str:
    """Create or replace the PhotoBridge Curves adjustment layer.

    Set output values for input levels 64, 128 and 192.
    Neutral values are 64, 128 and 192 respectively.
    """

    if not 0 < shadows < midtones < highlights < 255:
        raise ValueError("Curve values must increase monotonically")

    javascript = """
    var doc = app.activeDocument;

    if (doc.name !== "DSC02705.psd") {
        throw new Error("Unexpected active document");
    }

    var oldLayer = null;

    for (var i = 0; i < doc.artLayers.length; i++) {
        if (doc.artLayers[i].name === "PhotoBridge Curves") {
            oldLayer = doc.artLayers[i];
            if (oldLayer.kind !== LayerKind.CURVES) {
                throw new Error("Existing layer is not Curves");
            }
            break;
        }
    }

    var makeDesc = new ActionDescriptor();
    var ref = new ActionReference();
    ref.putClass(stringIDToTypeID("adjustmentLayer"));
    makeDesc.putReference(charIDToTypeID("null"), ref);

    var layerDesc = new ActionDescriptor();
    layerDesc.putString(charIDToTypeID("Nm  "),
                        "PhotoBridge Curves");

    var curvesDesc = new ActionDescriptor();
    var adjustments = new ActionList();
    var channelDesc = new ActionDescriptor();
    var channelRef = new ActionReference();

    channelRef.putEnumerated(
        charIDToTypeID("Chnl"),
        charIDToTypeID("Chnl"),
        charIDToTypeID("Cmps")
    );

    channelDesc.putReference(
        charIDToTypeID("Chnl"), channelRef
    );

    var points = new ActionList();
    var values = [
        [0, 0],
        [64, SHADOW_VALUE],
        [128, MIDTONE_VALUE],
        [192, HIGHLIGHT_VALUE],
        [255, 255]
    ];

    for (var j = 0; j < values.length; j++) {
        var point = new ActionDescriptor();
        point.putDouble(charIDToTypeID("Hrzn"), values[j][0]);
        point.putDouble(charIDToTypeID("Vrtc"), values[j][1]);
        points.putObject(charIDToTypeID("Pnt "), point);
    }

    channelDesc.putList(charIDToTypeID("Crv "), points);
    adjustments.putObject(
        charIDToTypeID("CrvA"), channelDesc
    );

    curvesDesc.putList(
        charIDToTypeID("Adjs"), adjustments
    );

    layerDesc.putObject(
        charIDToTypeID("Type"),
        charIDToTypeID("Crvs"),
        curvesDesc
    );

    makeDesc.putObject(
        charIDToTypeID("Usng"),
        stringIDToTypeID("adjustmentLayer"),
        layerDesc
    );

    executeAction(
        charIDToTypeID("Mk  "),
        makeDesc,
        DialogModes.NO
    );

    var newLayer = doc.activeLayer;

    if (oldLayer !== null) {
        oldLayer.remove();
    }

    newLayer.name = "PhotoBridge Curves";
    "Curves adjustment layer created";
    """

    javascript = javascript.replace(
        "SHADOW_VALUE", str(shadows)
    ).replace(
        "MIDTONE_VALUE", str(midtones)
    ).replace(
        "HIGHLIGHT_VALUE", str(highlights)
    )

    script = """
    on run argv
        tell application "/Applications/Adobe Photoshop 2027/Adobe Photoshop 2027.app"
            if name of current document is not "DSC02705.psd" then
                error "Unexpected active document"
            end if
            do javascript (item 1 of argv)
        end tell
    end run
    """

    result = subprocess.run(
        ["/usr/bin/osascript", "-e", script, javascript],
        capture_output=True,
        text=True,
        timeout=60
    )

    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip())

    return result.stdout.strip()


if __name__ == "__main__":
    mcp.run(transport="stdio")
