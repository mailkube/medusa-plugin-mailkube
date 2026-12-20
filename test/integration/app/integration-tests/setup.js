// Medusa bundles its own @mikro-orm packages (`@medusajs/deps`); the application reaches them
// through the framework's re-exports, never as direct dependencies of its own.
const { MetadataStorage } = require("@medusajs/framework/mikro-orm/core");

MetadataStorage.clear();
