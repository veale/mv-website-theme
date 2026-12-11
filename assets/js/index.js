// JavaScript files are compiled and minified during the build process to the assets/built folder. See available scripts in the package.json file.

// Import CSS
import "../css/index.css";

// Import JS
import menuOpen from "./menuOpen";
import infiniteScroll from "./infiniteScroll";
import radialNav from "./radialNav";
import shootingStars from "./shootingStars";
import smallcaps from "./smallcaps";
import sidenotes from "./sidenotes";


// Run each feature independently, so one failing (e.g. a missing element on an
// unusual page) can't stop the others. smallcaps must run before sidenotes,
// which copies footnote content into the margin.
[menuOpen, infiniteScroll, radialNav, shootingStars, smallcaps, sidenotes].forEach((init) => {
    try {
        init();
    } catch (err) {
        console.error(`[theme] ${init.name} failed`, err);
    }
});
