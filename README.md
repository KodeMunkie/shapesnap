# 🃏 Shapesnap 🃏
> Transform images to SVG using primitive shapes.

This library renders raster images to SVG images.

The algorithm repeatedly generates and mutates shapes, keeping only those that closely match the original bitmap. 

Effectively it plays the card game "snap" with shapes until it finds a good match.

The code has largely been ported from the [last known good fork of cutout](https://github.com/piwodlaiwo/cutout) which itself is derived from [Primitive](https://github.com/fogleman/primitive).

As per original, this has
- No native, non-javascript dependencies (so no node-canvas, as that relies on Cairo)
- No browser specific APIs (even though it can be bundled for the browser without any problems)
- Modular and not tied to a single implementation, so it can fit in any project

New features
- Ported to Typescript and ES6
- Replaced d3 randomNormal with a [faster random algorithm (gteat)](https://strainer.github.io/Fdrandom.js/) for shape generation that has a greater central bell curve (anecdotally better fitting in fewer iterations).
- Fixed a race condition causing NaNs in randomNormal only seen after a 5K+ iterations caused by a bug in the original d3 randomNormal implementation.
- Replaced missing "dainty" utility lib npm dependency with a small function to do the same thing (thanks go to [swanie21's](https://github.com/swanie21) svg info page [svg-shapes](https://github.com/swanie21/svg-shapes) for the crash course).
- Provided a direct runner.ts using [Jimp](https://github.com/jimp-dev/jimp) to use with your own images. (Original used direct ndarrays or the cutout-cli project which is now unavailable).
- Added [open licenced pexels.com](https://www.pexels.com/license/) example images. 
- Cleaned up/modernised the code (an ongoing thing),

Additionally, I'm investigating further performance improvements using webworkers to split the variants work over multiple threads.

## Examples with Increasing Detail

| Raster input                                  | Svg result                                    |
|:----------------------------------------------|:----------------------------------------------|
| <img src="images/cooldude.jpg" width=500/>    | <img src="images/cooldude.svg" width=500/>    |
| <img src="images/timessquare.jpg" width=500/> | <img src="images/timessquare.svg" width=500/> |
| <img src="images/robot.png" width=500/>       | <img src="images/robot.svg" width=500/>       |

# Usage
Note that this is only a quickly created script with a hardcoded config for my own testing but felt it would be useful for others to try it out before using the API.

## Usage with tsx installed globally

```
npm install -g tsx
tsx runner.ts images/robot.png ./robot.svg
```
## Building the library

```
npm run build
```

This bundles the library (not the runner) to `dist/Shapesnap.js`, with type declarations, for use through the API below.

# API

## Usage

```javascript
import { Shapesnap } from 'shapesnap';
```

Auto stepping with [options.steps]
```javascript
return new Shapesnap( target, [options] ).autoStep().svg
```

Within a for loop
```javascript
for (let i = 0; i < steps; i++) {
    shapesnap.step(); // number of rendered shapes
}
return shapesnap.svg;
```


## Constructor
### new Shapesnap( target, [options] )

## Options

| Param                      | Type                              | Default                                                                               | Description                                                                                                                                                                              |
|----------------------------|-----------------------------------|---------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| target                     | <code>NdArray</code>              |                                                                                       | The image to render to svg, shaped `[width, height, channels]` with RGB or RGBA channels from 0 - 255                                                                                                                                                            |
| [options]                  | <code>Object</code>               | All of the below                                                                      | Configuration options. Every option is optional; missing or invalid values fall back to the defaults, and the object you pass is not modified                                                                                                                                                                 |
| [options.alpha]            | <code>number</code>               | <code>192</code>                                                                      | The opacity of the shapes (1-255)                                                                                                                                                        |
| [options.amountOfShapes]   | <code>number</code>               | <code>40</code>                                                                       | The number of shapes to try per step                                                                                                                                                     |
| [options.amountOfAttempts] | <code>number</code>               | <code>2</code>                                                                        | The number of times to mutate each candidate shape                                                                                                                                       |
| [options.backgroundColor]  | <code>Object</code>               | Average color of the target                                                           | Optional background color, expressed as an object `{ r, g, b, a }` where `r`, `g` and `b` are 0 - 255 and `a` should be 255 (opaque)                                                     |
| [options.maxSize]          | <code>number</code>               | <code>24</code>                                                                       | The maximum initial size of any shape in SVG pixels e.g. for radius it is 1x, for width 2x. Also bounds how far a shape can move or resize in one mutation.                                                                                                    |
| [options.shapeTypes]       | <code>Array.&lt;string&gt;</code> | ```'Circle', 'Cubic', 'Ellipse', 'Line', 'Quadratic', 'Rect', 'Square', 'Triangle'``` | The types of shapes to use when generating the image, available are: `Circle`, `Cubic`, `RotatedEllipse`, `Ellipse`, `Line`, `Quadratic`, `Rect`, `RotatedRect`, `Square` and `Triangle`. The rotated types are opt-in. |
| [options.steps]            | <code>number</code>               | <code>2400</code>                                                                     | The number of steps to attempt, this is directly relational to the number of final shapes in the image                                                                                   |


<a name="Shapesnap+image"></a>
### shapesnap.image ⇒ <code>NdArray</code>
Get the current image

<a name="Shapesnap+svg"></a>
### shapesnap.svg ⇒ <code>string</code>
Get the current svg

<a name="Shapesnap+svg"></a>
### shapesnap.shapes ⇒ <code>ShapeColor[]</code>
Get the current internal model of shapes

<a name="Shapesnap+difference"></a>
### shapesnap.difference ⇒ <code>number</code>
Get the current difference

<a name="Shapesnap+step"></a>
### shapesnap.step() ⇒ <code>Shapesnap</code>
Add a single new shape

### shapesnap.autoStep( [callback: (progress:String) => void] ) ⇒ <code>Shapesnap</code>
Adds the option.steps number of steps with each 10% progression passed to the (optional) callback.
If no callback is specified it outputs to the console.

## Credits

- [Primitive](https://github.com/fogleman/primitive)
- [Primitive.js](https://github.com/ondras/primitive.js)
- [Geometrize](https://github.com/Tw1ddle/geometrize-haxe)
- [Ismay](https://github.com/ismay) for the original implementation.
- [Piwodlaiwo](https://github.com/piwodlaiwo) for retaining a fork of the original. 

## License

[MIT](http://mit-license.org/)
