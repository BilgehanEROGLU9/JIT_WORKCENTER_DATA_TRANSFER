module.exports = (sequelize, DataTypes) => {
  const boyahane = sequelize.define(
    'boyahane',
    {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      stockName: DataTypes.TEXT('tiny'),
      stockCode: DataTypes.TEXT('tiny'),
      paintB: DataTypes.TEXT('tiny'),
      worksCode: DataTypes.TEXT('tiny'),
      injectionB: DataTypes.TEXT('tiny'),
      colorCode: DataTypes.INTEGER,
      delmeOK: DataTypes.INTEGER,
      montajOK: DataTypes.INTEGER,
      kaynakOK: DataTypes.INTEGER,

      modelType: DataTypes.TEXT('tiny'),
      status: DataTypes.INTEGER,
      pTime: DataTypes.DATE,
      cTime: DataTypes.DATE,
      sTime: DataTypes.DATE,
      pPerson: DataTypes.TEXT('tiny'),
      cPerson: DataTypes.TEXT('tiny'),
      sPerson: DataTypes.TEXT('tiny'),
    },
    {}
  );

  return boyahane;
};
