# Crestplot

English · [简体中文](./README.zh-CN.md)

**Check your lab calculations before you hand them in.**

[Open the free public beta](https://crestplot.aswaveby.com/). Paste calibration data from Excel to get a standard curve and the unknown concentration with its 95% error. Add the answer you worked out yourself, and Crestplot looks for the step where it went wrong.

No account or installation is required. Your data stays in your browser. The page requests static files from this site to load, prepare offline access and check for updates, and the hosting provider can see those visits. The interface is available in English and Simplified Chinese.

![Crestplot with a synthetic iron calibration: data tables on the left; on the right, a result of 8.7 ± 0.3 mg/L with a note that the dilution factor was not applied, above the calibration chart](./assets/workspace-en.png)

## Try it

The page opens with a synthetic example. To use your own data:

1. Copy the concentrations and readings in Excel or WPS and press `Ctrl+V` on the page. The first column is concentration; the rest are replicate readings.
2. Under **Unknowns**, enter the reading. If you diluted the sample, enter the factor or the two volumes.
3. Put your own result in **My answer**. If it doesn't match, Crestplot recalculates with common mistakes and shows which one gives your number.
4. Choose **Copy chart**, paste into Word and set the width to 14 cm. You can also copy the results table and the calculation steps.

## What it checks

- **Common mistakes.** Dilution not applied, inverted or built from the wrong volumes; intercept missing or with the wrong sign; blank subtracted from only one side; line forced through the origin; x and y swapped; units off by 1000. It recognizes one mistake at a time.
- **Your data.** A standard that sits away from the others, scattered replicates, a slope in the wrong direction, mixed mAU and AU, extrapolation, negative results, and results that can't be told apart from zero.

A hint asks you to check something. It does not mean the data is wrong, and Crestplot never removes a point for you.

## How it calculates

Replicates are averaged at each concentration, and the means are fitted by least squares with equal weight. You can subtract the blank or fix the intercept at zero. The 95% error covers the curve and the readings only. It leaves out pipetting, volumetric and weighing errors. No error is shown when there are only two concentrations or the standards are too few or too scattered.

Weighted regression, nonlinear fits and automatic outlier removal are not included.

## Your data

Crestplot saves one worksheet in this browser. Clearing site data, or switching browser or computer, means you won't see it any more. **Download backup** gives you an unencrypted `.crestplot` file with everything you entered, including sample names.

Open the save menu in the top bar. When it says **Ready for offline use**, the same address opens without a connection.

## Run locally

You need Node.js 24 and npm.

```powershell
npm ci
npm run check
npm run build
npm start
```

Open [http://localhost:4174/](http://localhost:4174/). The local copy keeps its own draft and does not work offline.

## Feedback and license

Tested in Edge and Chrome on Windows. To report a problem, email [hello@aswaveby.com](mailto:hello@aswaveby.com) with your browser version and the steps to reproduce it. Leave out real data and personal information.

The source code is available under the [MIT License](./LICENSE), copyright ASWAVEBY LLC. No trademark rights are granted. See [third-party notices](./THIRD_PARTY_NOTICES.md) for the bundled fonts.
