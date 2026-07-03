const express = require('express');
const bodyParser = require('body-parser');
const http = require('http');
const allRoutes = require('./routes');
require("./cronJobs");

const app = express();
const port = 3567;

app.use(bodyParser.json({
    limit: '50mb'
}));

app.use(bodyParser.urlencoded({
    limit: '50mb',
    extended: false,
    parameterLimit: 50000
}));

app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, DELETE, PATCH');
    res.header('Allow', 'GET, POST, OPTIONS, PUT, DELETE, PATCH');

    next();
});

app.use(allRoutes);

const httpServer = http.createServer(app);

httpServer.listen(port, function () {
    console.log('Server Started Port : ' + port);
});

