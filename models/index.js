"use strict";

const fs = require("fs");
const path = require("path");
const {
  Sequelize,
  DataTypes
} = require('sequelize');
const basename = path.basename(__filename);
const config = require(__dirname + "/../config/config.json");
const db = {};

let sequelize;

db.localDB = new Sequelize(config.db.local);
db.boyahaneDB = new Sequelize(config.db.boyahane);
db.eesDB = new Sequelize(config.db.ees);
db.caniasDB = new Sequelize(config.db.canias); // bilgehan canias
db.hatDB = new Sequelize(config.db.hatDB); // montaj makinesi
db.kaynakDB = new Sequelize(config.db.kaynakDB); //QP kaynak makinesi
db.delmeDB = new Sequelize(config.db.delmeDB);  // delme makinesi
db.jitDB = new Sequelize(config.db.jitDB);
db.connectorDB = new Sequelize(config.db.connectorDB);
db.vwSpoilerKapama = new Sequelize(config.db.vwSpoilerKapama);
db.vwRLine = new Sequelize(config.db.vwRLine);

db.uretim = new Sequelize(config.db.uretim);


db.sequelize = sequelize;
db.Sequelize = Sequelize;

fs
  .readdirSync(__dirname + '/localDB')
  .filter(file =>
    (file.indexOf('.') !== 0) &&
    (file !== basename) &&
    (file.slice(-3) === '.js'))
  .forEach(file => {
    const model = require(path.join(__dirname + '/localDB', file))(db.localDB, DataTypes);
    db[model.name] = model;
  });

module.exports = db;