sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/Fragment",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator"
], function (Controller, JSONModel, Fragment, MessageToast, MessageBox, Filter, FilterOperator) {
    "use strict";

    const DEFAULT_EMAIL = "SHIVASHANKAR@MRPL.CO.IN";

    return Controller.extend("outstation.medicaloutstation.controller.Outstation", {

        _getEmptyOutstationRecord: function () {
            const sEmail = (this._getLaunchpadEmail() || DEFAULT_EMAIL).trim();
            return {
                pernr: this._sCurrentPernr || "",
                usr_id: sEmail,
                dependantName: "",
                relation: "Self",
                formdate: "",
                todate: "",
                place: "",
                purposeToVisit: ""
            };
        },

        onInit: function () {
            this._sCurrentPernr = "";
            this._sSearchQuery = "";

            const oDependantsModel = new JSONModel({
                dependants: []
            });
            this.getView().setModel(oDependantsModel, "dependants");

            const oOutstationModel = new JSONModel({
                outstationRecord: this._getEmptyOutstationRecord(),
                outstationRecords: []
            });
            this.getView().setModel(oOutstationModel, "outstation");

            this._applyUserFilterToTable();
            this._loadDependantsFromDestinationService();
        },

        _getLaunchpadEmail: function () {
            let sEmail = DEFAULT_EMAIL;
            if (sap && sap.ushell && sap.ushell.Container !== undefined) {
                if (sap.ushell.Container.getService("UserInfo").getEmail()) {
                    sEmail = sap.ushell.Container.getService("UserInfo").getEmail();
                }
            }
            return sEmail;
        },

        onSearchOutstation: function (oEvent) {
            const oSource = oEvent && oEvent.getSource && oEvent.getSource();
            let sQuery = "";

            if (oEvent && typeof oEvent.getParameter === "function") {
                sQuery = oEvent.getParameter("query") ?? oEvent.getParameter("value") ?? "";
            }
            if (!sQuery && oSource && typeof oSource.getValue === "function") {
                sQuery = oSource.getValue() || "";
            }

            this._sSearchQuery = String(sQuery).trim().toLowerCase();
            this._applyUserFilterToTable();
        },

        _buildSearchFilter: function (sQuery) {
            if (!sQuery) {
                return null;
            }

            return new Filter({
                and: false,
                filters: [
                    new Filter("pernr", FilterOperator.Contains, sQuery),
                    new Filter("usr_id", FilterOperator.Contains, sQuery),
                    new Filter("dependantName", FilterOperator.Contains, sQuery),
                    new Filter("relation", FilterOperator.Contains, sQuery),
                    new Filter("formdate", FilterOperator.Contains, sQuery),
                    new Filter("todate", FilterOperator.Contains, sQuery),
                    new Filter("place", FilterOperator.Contains, sQuery),
                    new Filter("purposeToVisit", FilterOperator.Contains, sQuery)
                ]
            });
        },

        _normalizePernr: function (vPernr) {
            return String(vPernr || "").trim().replace(/^0+/, "");
        },

        _applyUserFilterToTable: function () {
            const aTableIds = ["idoutstationClaimsTable", "idhrOutstationClaimsTable"];
            const sTargetPernr = this._normalizePernr(this._sCurrentPernr);
            const sTargetEmail = (this._getLaunchpadEmail() || DEFAULT_EMAIL).trim().toLowerCase();

            let oOwnerFilter = null;

            if (sTargetPernr) {
                oOwnerFilter = new Filter({
                    path: "pernr",
                    test: function (vValue) {
                        return String(vValue || "").trim().replace(/^0+/, "") === sTargetPernr;
                    }
                });
            } else if (sTargetEmail) {
                oOwnerFilter = new Filter({
                    path: "usr_id",
                    test: function (vValue) {
                        return String(vValue || "").trim().toLowerCase() === sTargetEmail;
                    }
                });
            } else {
                oOwnerFilter = new Filter("usr_id", FilterOperator.EQ, "__NO_USER__");
            }

            const oSearchFilter = this._buildSearchFilter(this._sSearchQuery);
            const aActiveFilters = oSearchFilter
                ? [new Filter({ and: true, filters: [oOwnerFilter, oSearchFilter] })]
                : [oOwnerFilter];

            aTableIds.forEach(function (sTableId) {
                const oTable = this.byId(sTableId);
                const oBinding = oTable && oTable.getBinding("items");
                if (oBinding) {
                    oBinding.filter(aActiveFilters);
                }
            }.bind(this));
        },

        _readSet: function (oModel, sPath, sEmail) {
            const mParams = {
                filters: [new Filter("USRID_LONG", FilterOperator.EQ, sEmail)],
                urlParameters: { USRID_LONG: sEmail }
            };

            return new Promise(function (resolve, reject) {
                oModel.read(sPath, Object.assign({}, mParams, {
                    success: function (oData) {
                        resolve((oData && oData.results) || []);
                    },
                    error: function () {
                        oModel.read(sPath, {
                            filters: mParams.filters,
                            success: function (oData) {
                                resolve((oData && oData.results) || []);
                            },
                            error: reject
                        });
                    }
                }));
            });
        },

        _normalizeRelation: function (sRelation) {
            const sKey = (sRelation || "").trim().toLowerCase();
            const mMap = {
                self: "Self",
                spouse: "Spouse",
                husband: "Spouse",
                wife: "Spouse",
                son: "Son",
                daughter: "Daughter",
                father: "Father",
                mother: "Mother"
            };
            return mMap[sKey] || (sRelation || "").trim();
        },

        _loadDependantsFromDestinationService: async function () {
            const oODataModel = this.getOwnerComponent().getModel() || this.getView().getModel();
            const oDependantsModel = this.getView().getModel("dependants");
            const oOutstationModel = this.getView().getModel("outstation");

            if (!oODataModel || !oDependantsModel) {
                return;
            }

            const sEmail = (this._getLaunchpadEmail() || DEFAULT_EMAIL).trim();
            const sUpperEmail = sEmail.toUpperCase();

            let sPernr = "";
            try {
                const aEmployees = await this._readSet(oODataModel, "/ZHR_EMPDETAILSSet", sUpperEmail);
                const oEmp = aEmployees[0];
                if (oEmp && oEmp.PERNR) {
                    sPernr = this._normalizePernr(oEmp.PERNR);
                    this._sCurrentPernr = sPernr;
                    if (oOutstationModel) {
                        oOutstationModel.setProperty("/outstationRecord/pernr", sPernr);
                        oOutstationModel.setProperty("/outstationRecord/usr_id", sEmail);
                    }
                    this._applyUserFilterToTable();
                }
            } catch (oErr) {
                console.error("Failed reading /ZHR_EMPDETAILSSet:", oErr);
            }

            try {
                const aMedRows = await this._readSet(oODataModel, "/ZHR_GetMedSet", sUpperEmail);

                // Keep all dependants belonging to this PERNR / user (1 pernr -> many dependants)
                const aMappedDependants = aMedRows
                    .filter(function (oRow) {
                        const sRowPernr = String(oRow.Pernr || oRow.PERNR || "").trim().replace(/^0+/, "");
                        const sRowUsr = String(oRow.USRID_LONG || "").trim().toLowerCase();
                        return (sPernr && sRowPernr === sPernr) || sRowUsr === sEmail.toLowerCase();
                    })
                    .map(function (oRow) {
                        return {
                            pernr: String(oRow.Pernr || oRow.PERNR || sPernr || "").trim(),
                            usr_id: String(oRow.USRID_LONG || sEmail).trim(),
                            dependantName: oRow.DEPNAME || "",
                            relationshipType: this._normalizeRelation(oRow.RELATIONTYPE),
                            dob: oRow.DOB || oRow.GBDAT || ""
                        };
                    }.bind(this));

                oDependantsModel.setProperty("/dependants", aMappedDependants);

                if (aMappedDependants.length > 0 && oOutstationModel) {
                    const oFirst = aMappedDependants[0];
                    oOutstationModel.setProperty("/outstationRecord/pernr", oFirst.pernr || sPernr);
                    oOutstationModel.setProperty("/outstationRecord/usr_id", oFirst.usr_id || sEmail);
                    oOutstationModel.setProperty("/outstationRecord/dependantName", oFirst.dependantName);
                    oOutstationModel.setProperty("/outstationRecord/relation", oFirst.relationshipType);
                }
            } catch (oErr) {
                console.error("Failed reading /ZHR_GetMedSet:", oErr);
            }
        },

        onSelectDependant: function (oEvent) {
            const oItem = oEvent.getParameter("selectedItem");
            const oOutstationModel = this.getView().getModel("outstation");
            if (!oOutstationModel) {
                return;
            }

            const oDependant = oItem && oItem.getBindingContext("dependants")
                ? oItem.getBindingContext("dependants").getObject()
                : null;

            oOutstationModel.setProperty("/outstationRecord/dependantName", oDependant ? oDependant.dependantName : "");
            oOutstationModel.setProperty(
                "/outstationRecord/relation",
                oDependant ? this._normalizeRelation(oDependant.relationshipType) : ""
            );
            if (oDependant && oDependant.pernr) {
                oOutstationModel.setProperty("/outstationRecord/pernr", oDependant.pernr);
            }
            if (oDependant && oDependant.usr_id) {
                oOutstationModel.setProperty("/outstationRecord/usr_id", oDependant.usr_id);
            }
        },

        _openOutstationDialog: function (oData, bIsEdit, sEditPath) {
            const oView = this.getView();
            const oOutstationModel = oView.getModel("outstation");

            this._bIsEditMode = !!bIsEdit;
            this._sEditPath = bIsEdit ? sEditPath : null;

            oOutstationModel.setProperty(
                "/outstationRecord",
                Object.assign(this._getEmptyOutstationRecord(), oData || {})
            );

            if (!this._pOutstationDialog) {
                this._pOutstationDialog = Fragment.load({
                    id: oView.getId(),
                    name: "outstation.medicaloutstation.view.fragments.AddOutstationDialog",
                    controller: this
                }).then(function (oDialog) {
                    oView.addDependent(oDialog);
                    return oDialog;
                });
            }

            this._pOutstationDialog.then(function (oDialog) {
                oDialog.setTitle(bIsEdit ? "Edit Out of Station Record" : "Add Out of Station Record");
                oDialog.open();
            });
        },

        OnAddOutStation: function () {
            this._openOutstationDialog(null, false, null);
        },

        onHrRowPress: function (oEvent) {
            const oContext = oEvent.getSource().getBindingContext("outstation");
            if (oContext) {
                this._openOutstationDialog(Object.assign({}, oContext.getObject()), true, oContext.getPath());
            }
        },

        onSaveOutstation: function () {
            const oOutstationModel = this.getView().getModel("outstation");
            const oRecord = oOutstationModel.getProperty("/outstationRecord") || {};

            const sPernr = String(oRecord.pernr || this._sCurrentPernr || "").trim();
            const sUsrId = String(oRecord.usr_id || this._getLaunchpadEmail() || DEFAULT_EMAIL).trim();
            const sName = String(oRecord.dependantName || "").trim();
            const sRelation = String(oRecord.relation || "Self").trim();
            const sPlace = String(oRecord.place || "").trim();
            const sFromDate = String(oRecord.formdate || "").trim();
            const sToDate = String(oRecord.todate || "").trim();
            const sPurpose = String(oRecord.purposeToVisit || "").trim();

            if (!sName || !sPlace || !sFromDate || !sToDate || !sPurpose) {
                MessageBox.error("Please fill all required fields.");
                return;
            }

            const oFromDate = new Date(sFromDate);
            const oToDate = new Date(sToDate);

            if (!isNaN(oFromDate.getTime()) && !isNaN(oToDate.getTime()) && oToDate < oFromDate) {
                MessageBox.error("To Date cannot be before From Date.");
                return;
            }

            const oPayload = {
                pernr: sPernr,
                usr_id: sUsrId,
                dependantName: sName,
                relation: sRelation,
                formdate: sFromDate,
                todate: sToDate,
                place: sPlace,
                purposeToVisit: sPurpose
            };

            if (this._bIsEditMode && this._sEditPath) {
                const oExisting = oOutstationModel.getProperty(this._sEditPath) || {};
                oOutstationModel.setProperty(this._sEditPath, Object.assign({}, oExisting, oPayload));
                MessageBox.success("Out of station record updated.");
            } else {
                const aRecords = oOutstationModel.getProperty("/outstationRecords") || [];
                aRecords.push(oPayload);
                oOutstationModel.setProperty("/outstationRecords", aRecords);
                MessageBox.success("Out of station record saved.");
            }

            this._applyUserFilterToTable();
            this.onCancelOutstation();
        },

        onCancelOutstation: function () {
            this.getView().getModel("outstation").setProperty("/outstationRecord", this._getEmptyOutstationRecord());
            if (this._pOutstationDialog) {
                this._pOutstationDialog.then(function (oDialog) {
                    oDialog.close();
                });
            }
        }
    });
});