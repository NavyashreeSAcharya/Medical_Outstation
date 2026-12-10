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
            const oFormModel = this.getView && this.getView().getModel("form");
            const sEmail = (this._getLaunchpadEmail() || DEFAULT_EMAIL).trim();
            return {
                pernr: this._sCurrentPernr || "",
                usr_id: sEmail,
                empName: (oFormModel && oFormModel.getProperty("/empName")) || "",
                designation: (oFormModel && oFormModel.getProperty("/designation")) || "",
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

            const oFormModel = new JSONModel({
                empName: "",
                designation: "",
                dependants: [],
                outstationRecords: [],
                outstationRecord: {
                    pernr: "",
                    usr_id: DEFAULT_EMAIL,
                    empName: "",
                    designation: "",
                    dependantName: "",
                    relation: "Self",
                    formdate: "",
                    todate: "",
                    place: "",
                    purposeToVisit: ""
                }
            });
            this.getView().setModel(oFormModel, "form");

            this._applyUserFilterToTable();
            this._loadDependantsFromDestinationService();
        },

        _getLaunchpadEmail: function () {
            let sEmail = DEFAULT_EMAIL;
            try {
                if (window.sap && sap.ushell && sap.ushell.Container) {
                    const oUserInfo = sap.ushell.Container.getService("UserInfo");
                    const sLaunchpadEmail = oUserInfo && oUserInfo.getEmail && oUserInfo.getEmail();
                    if (sLaunchpadEmail) {
                        sEmail = sLaunchpadEmail;
                    }
                }
            } catch (oErr) {
                // Keep DEFAULT_EMAIL outside Launchpad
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
                    new Filter("empName", FilterOperator.Contains, sQuery),
                    new Filter("designation", FilterOperator.Contains, sQuery),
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

        _loadDependantsFromDestinationService: async function () {
            const oODataModel = this.getOwnerComponent().getModel() || this.getView().getModel();
            const oFormModel = this.getView().getModel("form");

            if (!oODataModel || !oFormModel) {
                return;
            }

            const sEmail = (this._getLaunchpadEmail() || DEFAULT_EMAIL).trim();
            const sUpperEmail = sEmail.toUpperCase();

            let sPernr = "";
            let sEmpName = "";
            let sDesignation = "";

            try {
                const aEmployees = await this._readSet(oODataModel, "/ZHR_EMPDETAILSSet", sUpperEmail);
                const oEmp = aEmployees[0];
                if (oEmp) {
                    sEmpName = String(oEmp.ENAME || "").trim();
                    sDesignation = String(oEmp.DESIGNATION || "").trim();

                    oFormModel.setProperty("/empName", sEmpName);
                    oFormModel.setProperty("/designation", sDesignation);
                    oFormModel.setProperty("/outstationRecord/empName", sEmpName);
                    oFormModel.setProperty("/outstationRecord/designation", sDesignation);

                    if (oEmp.PERNR) {
                        sPernr = this._normalizePernr(oEmp.PERNR);
                        this._sCurrentPernr = sPernr;
                        oFormModel.setProperty("/outstationRecord/pernr", sPernr);
                        oFormModel.setProperty("/outstationRecord/usr_id", sEmail);
                        this._applyUserFilterToTable();
                    }
                }
            } catch (oErr) {
                console.error("Failed reading /ZHR_EMPDETAILSSet:", oErr);
            }

            try {
                const aMedRows = await this._readSet(oODataModel, "/ZHR_GetMedSet", sUpperEmail);

                const aMappedDependants = aMedRows
                    .filter(function (oRow) {
                        const sRowPernr = String(oRow.Pernr || oRow.PERNR || "").trim().replace(/^0+/, "");
                        const sRowUsr = String(oRow.USRID_LONG || "").trim().toLowerCase();
                        return (sPernr && sRowPernr === sPernr) || sRowUsr === sEmail.toLowerCase();
                    })
                    .map(function (oRow) {
                        const sRelation = String(
                            oRow.RELATIONTYPE ||
                            oRow.RELAT_TEXT ||
                            oRow.RELAT ||
                            oRow.RELATION ||
                            ""
                        ).trim();

                        return {
                            pernr: String(oRow.Pernr || oRow.PERNR || sPernr || "").trim(),
                            usr_id: String(oRow.USRID_LONG || sEmail).trim(),
                            dependantName: String(oRow.DEPNAME || "").trim(),
                            relationshipType: sRelation,
                            dob: oRow.DOB || oRow.GBDAT || ""
                        };
                    });

                oFormModel.setProperty("/dependants", aMappedDependants);

                if (aMappedDependants.length > 0) {
                    const oFirst = aMappedDependants[0];
                    oFormModel.setProperty("/outstationRecord/pernr", oFirst.pernr || sPernr);
                    oFormModel.setProperty("/outstationRecord/usr_id", oFirst.usr_id || sEmail);
                    oFormModel.setProperty("/outstationRecord/empName", sEmpName);
                    oFormModel.setProperty("/outstationRecord/designation", sDesignation);
                    oFormModel.setProperty("/outstationRecord/dependantName", oFirst.dependantName);
                    oFormModel.setProperty("/outstationRecord/relation", oFirst.relationshipType || "Self");
                }
            } catch (oErr) {
                console.error("Failed reading /ZHR_GetMedSet:", oErr);
            }
        },

        _openOutstationDialog: function (oData, bIsEdit, sEditPath) {
            const oView = this.getView();
            const oFormModel = oView.getModel("form");

            this._bIsEditMode = !!bIsEdit;
            this._sEditPath = bIsEdit ? sEditPath : null;

            const oRecord = Object.assign(
                this._getEmptyOutstationRecord(),
                bIsEdit ? (oData || {}) : {}
            );

            oFormModel.setProperty("/outstationRecord", oRecord);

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

        onSelectDependant: function (oEvent) {
            const oComboBox = oEvent.getSource();
            const oItem = oEvent.getParameter("selectedItem") || oComboBox.getSelectedItem();
            const oFormModel = this.getView().getModel("form");

            if (!oFormModel || !oItem) {
                return;
            }

            const oContext = oItem.getBindingContext("form");
            const oDependant = oContext && oContext.getObject();
            if (!oDependant) {
                return;
            }

            const sRawRelation = String(oDependant.relationshipType || oDependant.relation || "").trim();
            const sRelation = sRawRelation
                ? sRawRelation.charAt(0).toUpperCase() + sRawRelation.slice(1).toLowerCase()
                : "";

            oFormModel.setProperty("/outstationRecord/dependantName", oDependant.dependantName || "");
            oFormModel.setProperty("/outstationRecord/relation", sRelation);
            if (oDependant.pernr) {
                oFormModel.setProperty("/outstationRecord/pernr", oDependant.pernr);
            }
            if (oDependant.usr_id) {
                oFormModel.setProperty("/outstationRecord/usr_id", oDependant.usr_id);
            }

            oComboBox.close();
        },

        OnAddOutStation: function () {
            this._openOutstationDialog(null, false, null);
        },

        onHrRowPress: function (oEvent) {
            const oContext = oEvent.getSource().getBindingContext("form");
            if (oContext) {
                this._openOutstationDialog(Object.assign({}, oContext.getObject()), true, oContext.getPath());
            }
        },

        onSaveOutstation: function () {
            const oFormModel = this.getView().getModel("form");
            const oRecord = oFormModel.getProperty("/outstationRecord") || {};

            const sPernr = this._normalizePernr(oRecord.pernr || this._sCurrentPernr || "");
            const sUsrId = String(oRecord.usr_id || this._getLaunchpadEmail() || DEFAULT_EMAIL).trim();
            const sEmpName = String(oRecord.empName || oFormModel.getProperty("/empName") || "").trim();
            const sDesignation = String(oRecord.designation || oFormModel.getProperty("/designation") || "").trim();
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
            const oNow = new Date();
            const oToday = new Date(oNow.getFullYear(), oNow.getMonth(), oNow.getDate());

            if (!isNaN(oFromDate.getTime()) && !isNaN(oToDate.getTime()) && oToDate < oFromDate) {
                MessageBox.error("To Date cannot be before From Date.");
                return;
            }

            if (oFromDate < oToday || oToDate < oToday) {
                MessageBox.error("Back dates are not allowed. Dates cannot be before today.");
                return;
            }

            const oPayload = {
                pernr: sPernr,
                usr_id: sUsrId,
                empName: sEmpName,
                designation: sDesignation,
                dependantName: sName,
                relation: sRelation,
                formdate: sFromDate,
                todate: sToDate,
                place: sPlace,
                purposeToVisit: sPurpose
            };

            if (this._bIsEditMode && this._sEditPath) {
                const oExisting = oFormModel.getProperty(this._sEditPath) || {};
                oFormModel.setProperty(this._sEditPath, Object.assign({}, oExisting, oPayload));
                MessageBox.success("Out of station record updated.");
            } else {
                const aRecords = oFormModel.getProperty("/outstationRecords") || [];
                aRecords.push(oPayload);
                oFormModel.setProperty("/outstationRecords", aRecords);
                MessageBox.success("Out of station record saved.");
            }

            this._applyUserFilterToTable();
            this.onCancelOutstation();
        },

        onCancelOutstation: function () {
            this.getView().getModel("form").setProperty("/outstationRecord", this._getEmptyOutstationRecord());
            if (this._pOutstationDialog) {
                this._pOutstationDialog.then(function (oDialog) {
                    oDialog.close();
                });
            }
        }
    });
});