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


// Call the menu and infinite scroll functions
menuOpen();
infiniteScroll();
radialNav();
shootingStars();
smallcaps(); // before sidenotes, which copies note content
sidenotes();