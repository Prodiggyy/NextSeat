"use strict";
global.self = global;
global.window = global;
const S = require("../site/vendor/stellar-sdk.min.js");
require("../site/data/release.js");
const net = require("../site/testnet.js")(S, {});
const api = require("../site/review.js")(S, net, NS_RELEASE);
module.exports = { S, net, api };
