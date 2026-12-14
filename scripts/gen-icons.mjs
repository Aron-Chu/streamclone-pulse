#!/usr/bin/env node
// Keep the standalone toolbar command on the same mark and rasterizer as store builds.
import { generateToolbarIcons } from './gen-cws-icons.mjs'

await generateToolbarIcons()
